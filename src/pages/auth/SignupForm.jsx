import { useState } from "react";
import AuthLayout from "./components/AuthLayout";
import { LineInput } from "./components/LineInput";
import { checkId, PASSWORD_MAX, passwordRuleError } from "../../api/auth";
import "./SignupForm.css";

const SignupForm = ({ initial = {}, onNext, onFindAccount, onBack }) => {
  const [nickname, setNickname] = useState(initial.nickname ?? ""); // nickname
  const [loginId, setLoginId] = useState(initial.loginId ?? "");           // id
  const [password, setPassword] = useState(initial.password ?? "");
  const [passwordConfirm, setPasswordConfirm] = useState(initial.password ?? "");
  const [checking, setChecking] = useState(false); // 아이디 중복 확인 중 (그동안 다시 눌러도 무시한다)

  const validate = () => {
    if (!nickname.trim() || !loginId.trim() || !password || !passwordConfirm) {
      alert("모든 항목을 입력하세요.");
      return false;
    }
    if (nickname.length > 10) {
      alert("닉네임은 10글자 이내로 입력하세요.");
      return false;
    }
    if (loginId.replace(/\s/g, "").length > 21) {
      alert("아이디는 공백 제외 21자 이내로 입력하세요.");
      return false;
    }
    const pwError = passwordRuleError(password);
    if (pwError) {
      alert(pwError);
      return false;
    }
    if (password !== passwordConfirm) {
      alert("비밀번호가 일치하지 않습니다.");
      return false;
    }
    return true;
  };

  const handleNext = async () => {
    if (checking || !validate()) return;
    // 이미 있는 아이디면 여기서 막는다. 서버가 없으면(data 없음) 일단 넘어가고 가입할 때 서버가 판단한다.
    setChecking(true);
    const { data } = await checkId(loginId.trim());
    setChecking(false);
    if (data?.available === false) {
      alert("이미 사용 중인 아이디입니다.");
      return;
    }
    onNext({ nickname: nickname.trim(), loginId: loginId.trim(), password });
  };

  // [다음] 버튼을 누르거나 어느 칸에서든 엔터를 누르면 넘어간다 (폼 제출)
  const handleSubmit = (e) => {
    e.preventDefault();
    handleNext();
  };

  return (
    <AuthLayout onBack={onBack}>
      <form className="signup-form" onSubmit={handleSubmit}>
        <h1>회원 가입하기</h1>

        <LineInput placeholder="나의 이름" value={nickname} onChange={setNickname} />
        <LineInput placeholder="아이디" value={loginId} onChange={setLoginId} />
        <LineInput
          placeholder="비밀번호 (8~50자, 특수문자 포함)"
          type="password"
          maxLength={PASSWORD_MAX}
          value={password}
          onChange={setPassword}
        />
        <LineInput
          placeholder="비밀번호 확인"
          type="password"
          maxLength={PASSWORD_MAX}
          value={passwordConfirm}
          onChange={setPasswordConfirm}
        />

        <div className="signup-footer">
          <button type="button" className="find-account" onClick={onFindAccount}>
            🔒 아이디 찾기 / 비밀번호 재설정
          </button>
        </div>

        <button type="submit" className="signup-submit" disabled={checking} aria-busy={checking}>
          {checking ? "확인 중…" : "다음"}
        </button>
      </form>
    </AuthLayout>
  );
};

export default SignupForm;