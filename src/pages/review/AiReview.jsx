import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { PATHS } from "../../routes";
import useFitScale from "../../hooks/useFitScale";
import useToast from "../../hooks/useToast";
import { canEditCommentary, syncCommentaries, updateCommentary } from "../bookSearch/bookStore";
import { Toast, XpTotal } from "../bookSearch/parts";
import { AskMascot, VMascot } from "../../components/Mascots";
import { aiErrorMessage, askNextQuestion, deleteReview, generateReview, MAX_MESSAGES } from "./aiReviewApi";
import { aiDraftFor, attachReadPages, canWriteToday, clearDraft, countDays, detachReadPages, saveAiDraft } from "./reviewExtras";
import { MAX_LENGTH } from "./ReviewModals";
import { formatDate } from "./format";
import moleImg from "../../images/dokddage.webp";
import chatMoleImg from "../../images/chat-dokddage.webp";
import "../bookSearch/BookSearch.css"; // 화면 틀(.bs, .bs-stage, .bs-canvas)과 알림(.bs-toast)을 같이 쓴다
import "./AiReview.css";

const DONE_MS = 1600; // "감상문을 모두 작성했어요!" 를 보여주는 시간

// AI 감상문 ("독다지와 함께"): 타이머에서 책을 덮고 '독다지와 함께'를 고르면 온다. (state.book = 나의 서재 또는 공동서재 책)
// 공동서재 책: 만든 감상문은 공동서재 감상문으로 저장된다. 하루 한 번이라 오늘 이미 썼으면 대화를 시작하지 않고,
//   지우는 API 가 없어서 [다시 만들기]는 없다.
//   chat    독다지가 묻고 내가 답한다 (POST /api/v1/reviews/interview)
//   writing "나눈 이야기를 바탕으로 감상문 작성 중..." (POST /api/v1/reviews/generate, 서버가 만들고 바로 저장)
//   done    "감상문을 모두 작성했어요!"
//   result  만든 감상문 확인 → 다시 만들기(대화부터 새로) / 수정(직접 고치기) / 저장하기(감상문 화면으로)
//           공동서재 감상문은 고치는 API 가 없어서 [수정]도 없다
// 채팅 중에 나가면 나눈 말을 남겨 두고(reviewExtras.saveAiDraft), 홈 말풍선의 [AI감상문 바로 가기]로 오면(state.resume) 이어서 한다.
const AiReview = () => {
  const scale = useFitScale();
  const navigate = useNavigate();
  const location = useLocation();
  const book = location.state?.book ?? null;
  const joint = Number.isInteger(book?.jointId);
  const [toast, showToast] = useToast();
  // 홈에서 이어 하러 왔으면 남겨 둔 채팅을 불러온다 (처음 한 번만 읽는다)
  const [saved] = useState(() => (location.state?.resume && book ? aiDraftFor(book) : null));

  const [step, setStep] = useState("chat");
  const [day, setDay] = useState(saved?.day ?? null);
  const [messages, setMessages] = useState(saved?.messages ?? []); // { role: "assistant" | "user", content }
  const [waiting, setWaiting] = useState(false); // 독다지의 답을 기다리는 중
  const [ready, setReady] = useState(saved?.ready ?? false); // 감상문을 만들 만큼 이야기했는지 (서버가 알려준다)
  const [error, setError] = useState("");
  const [input, setInput] = useState("");
  const [review, setReview] = useState(null); // { id, content, date }
  const [previousId, setPreviousId] = useState(null); // 다시 만드는 중이면 이전 감상문 번호
  const [draftText, setDraftText] = useState(null); // 결과를 직접 고치는 중이면 입력한 글
  const [saving, setSaving] = useState(false);
  // 오늘은 더 쓸 수 없는지: 공동서재에서 오늘 이미 쓴 경우 (null = 확인 중)
  const [todayDone, setTodayDone] = useState(null);
  const started = useRef(false);
  const listRef = useRef(null);
  // 감상문을 만들 수 있게 돼도 독다지가 더 물으면 계속 답할 수 있다. 메시지가 20개에 거의 차면 그때만 입력을 막는다
  const full = messages.length >= MAX_MESSAGES - 1;

  // 오늘이 몇 일차인지 (감상문 화면과 같은 계산)
  useEffect(() => {
    if (!book) return undefined;
    let alive = true;
    syncCommentaries(book, "me").then((list) => {
      if (!alive) return;
      const today = countDays(book, list);
      setDay(today);
      setTodayDone(!canWriteToday(book, list)); // 나의 서재 책은 같은 날 여러 번 쓸 수 있다
    });
    return () => {
      alive = false;
    };
  }, [book]);

  // history: 지금까지 나눈 말 (내가 방금 쓴 말 포함). 실패해도 내가 쓴 말은 화면에 남긴다
  const ask = async (history) => {
    setMessages(history);
    setWaiting(true);
    setError("");
    const result = await askNextQuestion(book, history);
    setWaiting(false);
    if (!result.ok) {
      setError(aiErrorMessage(result.status));
      return;
    }
    setMessages([...history, { role: "assistant", content: result.question }]);
    // 한 번 "만들 수 있음"이 되면 계속 이야기해도 [감상문 만들기] 는 남겨 둔다.
    // 메시지는 20개까지만 보낼 수 있다. 거의 찼으면 지금까지의 이야기로 감상문을 만든다
    setReady((before) => before || result.ready || history.length + 1 >= MAX_MESSAGES - 1);
  };

  // 첫 질문. 이어 하는 중이면 묻지 않는다 (마지막 말이 내 답이면 그 답에 대한 질문만 다시 받는다)
  // 오늘 감상문을 쓸 수 있는 걸 확인한 뒤에 시작한다
  useEffect(() => {
    if (!book || todayDone !== false || started.current) return;
    started.current = true;
    if (!saved) Promise.resolve().then(() => ask([]));
    else if (saved.messages.at(-1)?.role === "user") Promise.resolve().then(() => ask(saved.messages));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todayDone]);

  // 채팅 중에 나가도 이어 할 수 있게 나눈 말을 남긴다 (감상문을 만들면 지운다)
  // 다시 만드는 대화는 남기지 않는다: 이전 감상문이 아직 있어서, 이어 하면 감상문이 두 개가 된다
  useEffect(() => {
    if (book && step === "chat" && !todayDone && !previousId) saveAiDraft(book, day, messages, ready);
  }, [book, step, day, messages, ready, todayDone, previousId]);

  // 새 말이 오면 맨 아래로
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages, waiting]);

  const send = (e) => {
    e.preventDefault();
    const text = input.trim();
    if (!text || waiting || full || todayDone !== false) return;
    setInput("");
    ask([...messages, { role: "user", content: text }]);
  };

  const make = async () => {
    setStep("writing");
    const result = await generateReview(book, messages);
    if (!result.ok) {
      setStep("chat");
      showToast(aiErrorMessage(result.status));
      return;
    }
    clearDraft(); // 감상문이 저장됐으니 홈의 이어 하기 말풍선은 없앤다
    // 다시 만들기였으면 이전 감상문에 붙인 쪽수를 떼어 새 감상문에 붙인다
    if (previousId) detachReadPages(book, { day, serverId: previousId });
    attachReadPages(book, { day, serverId: result.reviewId }); // 타이머로 읽은 쪽수를 이 감상문에 붙인다
    // 새 감상문이 저장된 뒤 이전 것을 지운다 (감상문이 두 개 남지 않게)
    if (previousId) {
      deleteReview(previousId).then((ok) => !ok && showToast("이전 감상문을 지우지 못했어요."));
      setPreviousId(null);
    }
    setReview({ id: result.reviewId, content: result.content, date: new Date().toISOString() });
    setStep("done");
    setTimeout(() => setStep("result"), DONE_MS);
  };

  // 다시 만들기: 대화부터 새로 한다. 이전 감상문은 새 감상문이 저장된 뒤에 지운다 (중간에 나가면 남는다)
  // 나의 서재 책만 (공동서재는 지우는 API 가 없다)
  const restart = () => {
    if (!window.confirm("독다지와 처음부터 다시 이야기해요. 새 감상문을 만들면 지금 감상문은 지워져요. 다시 만들까요?")) return;
    setPreviousId(review.id);
    setReview(null);
    setReady(false);
    setInput("");
    setStep("chat");
    ask([]); // 첫 질문부터 다시
  };

  // 만든 감상문을 직접 고쳐서 저장한다. 서버가 받아줘야 바뀐다
  const saveEdit = async () => {
    const text = draftText.trim();
    if (!text || saving) return;
    if (text !== review.content) {
      setSaving(true);
      const result = await updateCommentary(book, { serverId: review.id }, text);
      setSaving(false);
      if (result !== "saved") {
        showToast("감상문을 고치지 못했어요.");
        return;
      }
      setReview({ ...review, content: text });
      showToast("감상문을 고쳤어요.");
    }
    setDraftText(null);
  };

  // 저장은 만들 때 서버가 이미 했다 → 감상문 화면에서 확인
  const goReviews = () => navigate(PATHS.review, { state: { book } });
  const writeMyself = () => navigate(`${PATHS.review}?write=1`, { state: { book } });

  if (!book) {
    return (
      <div className="bs ai">
        <p className="ai-none">타이머에서 책을 다 읽은 뒤 &apos;독다지와 함께&apos;를 눌러주세요.</p>
      </div>
    );
  }

  const heading = `${book.title}${day ? ` ${day}일차` : ""}`;

  return (
    <div className="bs ai">
      <XpTotal />
      <div className="bs-stage" style={{ "--s": scale }}>
        <div className="bs-canvas">
          {step === "chat" && todayDone && (
            <section className="ai-chat ai-today-done" aria-label="오늘 감상문">
              <header>
                <h1>{heading}</h1>
              </header>
              <div className="ai-today-done-body">
                <p>오늘의 감상문은 이미 작성했어요.</p>
                <p className="sub">감상문은 하루에 한 번만 쓸 수 있어요. 내일 또 이야기해요!</p>
                <button type="button" className="primary" onClick={goReviews}>
                  감상문 보러 가기
                </button>
              </div>
            </section>
          )}
          {step === "chat" && !todayDone && (
            <section className="ai-chat" aria-label="독다지와 감상문 이야기">
              <header>
                <h1>{heading}</h1>
              </header>

              <ol className="ai-messages" ref={listRef} aria-live="polite">
                {messages.map((m, i) => (
                  <li key={i} className={m.role === "assistant" ? "from-ai" : "from-me"}>
                    {m.role === "assistant" && <img className="ai-avatar" src={chatMoleImg} alt="" />}
                    <p>{m.content}</p>
                  </li>
                ))}
                {waiting && (
                  <li className="from-ai">
                    <img className="ai-avatar" src={chatMoleImg} alt="" />
                    <p className="ai-typing" aria-label="독다지가 답을 쓰는 중">
                      <i />
                      <i />
                      <i />
                    </p>
                  </li>
                )}
                {error && (
                  <li className="ai-error">
                    <p>{error}</p>
                    <div>
                      <button type="button" onClick={() => ask(messages)}>
                        다시 시도
                      </button>
                      {/* 다시 만드는 중에는 오늘 감상문이 이미 있어서 스스로 쓸 수 없다 → 이전 감상문으로 */}
                      <button type="button" onClick={previousId ? goReviews : writeMyself}>
                        {previousId ? "이전 감상문 보기" : "스스로 쓰기"}
                      </button>
                    </div>
                  </li>
                )}
              </ol>

              <form className="ai-input" onSubmit={send}>
                <input
                  value={input}
                  maxLength={2000}
                  disabled={full}
                  placeholder={full ? "이제 감상문을 만들어 볼까요?" : ready ? "더 이야기하거나 감상문을 만들어 보아요" : "떠오르는 대로 적어보아요"}
                  aria-label="독다지에게 답하기"
                  onChange={(e) => setInput(e.target.value)}
                />
                <button type="submit" disabled={!input.trim() || waiting || full || todayDone !== false}>
                  보내기
                </button>
              </form>
            </section>
          )}
          {(step === "writing" || step === "done") && (
            <section className="ai-status">
              <div className="ai-bubble">
                <p className="ai-bubble-sub">{heading}</p>
                <p className="ai-bubble-main">{step === "writing" ? "나눈 이야기를 바탕으로 감상문 작성 중..." : "감상문을 모두 작성했어요!"}</p>
              </div>
              {step === "writing" ? <AskMascot className="ai-status-mole" /> : <VMascot className="ai-status-mole" />}
              {step === "writing" && (
                <p className="ai-dots" aria-label="작성 중">
                  <i />
                  <i />
                  <i />
                </p>
              )}
            </section>
          )}

          {step === "result" && review && (
            <section className="ai-result">
              <article className="ai-result-card">
                <h1>{heading}</h1>
                {draftText === null ? (
                  <div className="ai-result-text">{review.content}</div>
                ) : (
                  <textarea
                    autoFocus
                    className="ai-result-text"
                    value={draftText}
                    maxLength={MAX_LENGTH}
                    aria-label="감상문 고치기"
                    onChange={(e) => setDraftText(e.target.value)}
                  />
                )}
                <p className="ai-result-count">
                  {(draftText ?? review.content).length}자 / {MAX_LENGTH}자
                </p>
                <footer>
                  <time>{formatDate(review.date)}</time>
                  {draftText === null ? (
                    <div>
                      {!joint && (
                        <button type="button" onClick={restart}>
                          다시 만들기
                        </button>
                      )}
                      {canEditCommentary(book, { serverId: review.id }) && (
                        <button type="button" onClick={() => setDraftText(review.content)}>
                          수정
                        </button>
                      )}
                      <button type="button" className="primary" onClick={goReviews}>
                        저장하기
                      </button>
                    </div>
                  ) : (
                    <div>
                      <button type="button" disabled={saving} onClick={() => setDraftText(null)}>
                        취소
                      </button>
                      <button type="button" className="primary" disabled={saving || !draftText.trim()} onClick={saveEdit}>
                        {saving ? "저장 중…" : "수정 완료"}
                      </button>
                    </div>
                  )}
                </footer>
              </article>
              <div className="ai-bubble small">
                <p className="ai-bubble-main">작성된 내용을 확인해봐요</p>
              </div>
              <img className="ai-result-mole" src={moleImg} alt="" />
            </section>
          )}

          <Toast message={toast} />
        </div>
        {/* 감상문을 만들 만큼 이야기했으면 화면 오른쪽 끝, 대화 카드 아랫선에 맞춰 [완료] (피그마 'AI 감상문'). 누르면 감상문을 만든다.
            화면이 넓어 판이 가운데로 가도 오른쪽 끝에 붙도록 판 밖(화면 틀)에 둔다 */}
        {step === "chat" && !todayDone && ready && (
          <button type="button" className="ai-make" onClick={make}>
            완료
          </button>
        )}
      </div>
    </div>
  );
};

export default AiReview;
