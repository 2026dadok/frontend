import { useMemo } from "react";

// 독서 달력: 하루에 읽은 시간만큼 칸 색이 진해진다. (올해 1월 ~ 12월, 한 줄이 한 주, 월요일부터)
// 단계: 10분 / 30분 / 60분 / 90분 이상은 1단계, 그 뒤로는 30분마다 한 단계씩 더 진해진다.
const WEEKDAYS = ["월", "화", "수", "목", "금", "토", "일"];
const WEEKS = 53;
const MAX_LEVEL = 10; // 이보다 진해지지는 않는다
const DAY_MS = 24 * 60 * 60 * 1000;

const levelOf = (minutes) => {
  if (!minutes || minutes < 10) return 0;
  if (minutes < 30) return 1;
  if (minutes < 60) return 2;
  if (minutes < 90) return 3;
  return Math.min(MAX_LEVEL, 4 + Math.floor((minutes - 90) / 30));
};

const colorOf = (level) =>
  level === 0 ? "#f8e8e9" : `hsl(348 60% ${Math.max(40, 82 - (level - 1) * 4.7)}%)`; // 안 읽은 날과 조금 읽은 날이 구분되게

// 읽은 시간 글자: 45분 / 1시간 / 1시간 15분
const durationText = (minutes) => {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m}분`;
  return m ? `${h}시간 ${m}분` : `${h}시간`;
};

const toKey = (date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

const ReadingCalendar = ({ year, log }) => {
  const cells = useMemo(() => {
    const jan1 = new Date(year, 0, 1);
    const start = new Date(year, 0, 1 - ((jan1.getDay() + 6) % 7)); // 1월 1일이 든 주의 월요일
    const list = [];
    for (let week = 0; week < WEEKS; week += 1) {
      for (let row = 0; row < 7; row += 1) {
        const date = new Date(start.getTime() + (week * 7 + row) * DAY_MS);
        list.push(date.getFullYear() === year ? date : null); // 올해가 아닌 칸은 비워 둔다
      }
    }
    return list;
  }, [year]);

  // 각 달 1일이 몇 번째 주(칸의 세로줄, 1부터)에 있는지: 그 줄 위에 달 이름을 적는다
  const months = useMemo(() => {
    const offset = (new Date(year, 0, 1).getDay() + 6) % 7;
    return Array.from({ length: 12 }, (_, m) => {
      const dayOfYear = Math.round((new Date(year, m, 1) - new Date(year, 0, 1)) / DAY_MS);
      return { label: `${m + 1}월`, column: Math.floor((dayOfYear + offset) / 7) + 1 };
    });
  }, [year]);

  return (
    <div className="lib-cal">
      <div className="lib-cal-months" aria-hidden="true">
        {months.map((m) => (
          <span key={m.label} style={{ gridColumn: `${m.column} / span 3` }}>{m.label}</span>
        ))}
      </div>
      <div className="lib-cal-body">
        <div className="lib-cal-days" aria-hidden="true">
          {WEEKDAYS.map((d) => (
            <span key={d}>{d}</span>
          ))}
        </div>
        <div className="lib-cal-grid">
          {cells.map((date, i) => {
            if (!date) return <span key={i} className="lib-cal-cell empty" />;
            const minutes = log[toKey(date)] ?? 0;
            return (
              <span
                key={i}
                className="lib-cal-cell"
                style={{ background: colorOf(levelOf(minutes)) }}
                // 읽은 날만 마우스를 올리면 말풍선으로 날짜와 읽은 시간을 보여준다
                data-tip={minutes > 0 ? `${date.getMonth() + 1}월 ${date.getDate()}일 · ${durationText(minutes)}` : undefined}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default ReadingCalendar;
