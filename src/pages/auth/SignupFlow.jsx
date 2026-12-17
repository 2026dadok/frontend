import { useState } from "react";
import SignupForm from "./SignupForm";
import EmailVerify from "./EmailVerify";
import AuthBirth from "./AuthBirth";
import AuthGoalTime from "./AuthGoalTime";
import { signup } from "../../api/auth";

const SignupFlow = ({ onComplete, onFindAccount, onBack }) => {
  const [step, setStep] = useState("signup");
  const [signupData, setSignupData] = useState({});

  const handleSignupNext = (formData) => {
    setSignupData((prev) => ({ ...prev, ...formData }));
    // 가입에 실패해 돌아온 경우, 이미 인증한 이메일이 있으면 다시 인증하지 않는다
    setStep(signupData.email ? "birth" : "emailVerify");
  };

  const handleEmailNext = ({ email }) => {
    setSignupData((prev) => ({ ...prev, email }));
    setStep("birth");
  };

  const handleBirthNext = (values) => {
    const birthday = `${values.YYYY}-${values.MM}-${values.DD}`;
    setSignupData((prev) => ({ ...prev, birthday }));
    setStep("goalTime");
  };

  const handleGoalNext = async (values) => {
    const goal_time = `${values.HRS}:${values.MIN}`; // 시:분 (초는 받지 않는다)

    // 백엔드 SignUpRequest(test 브랜치): { ID, password, name, email, birthdate("yyyy-MM-dd"), goal_time("HH:mm") }
    // 회원 테이블에는 닉네임이 없고 이름(name)과 아이디만 있다. 이름 칸에는 화면의 "닉네임" 입력을 보낸다.
    const payload = {
      ID: signupData.loginId,
      password: signupData.password,
      name: signupData.nickname,
      email: signupData.email,
      birthdate: signupData.birthday,
      goal_time,
    };

    const { ok, status, data } = await signup(payload);
    if (ok) {
      onComplete();
      return;
    }
    // 서버에 닿지 못했거나 서버 오류면 이 화면에 남아 [시작]을 다시 누르게 한다 (입력한 값 유지)
    if (status === 0 || status >= 500) {
      alert("회원가입을 마치지 못했어요. 잠시 후 [시작]을 다시 눌러주세요.");
      return;
    }
    const message = typeof data === "string" ? data : data?.message;
    alert(message || "회원가입을 마치지 못했어요. 입력한 내용을 확인해주세요.");
    // 이메일 문제면 인증부터 다시, 아니면 첫 화면에서 고친다 (입력한 값은 남아 있다)
    if (/이메일|인증/.test(String(message ?? ""))) {
      setSignupData((prev) => ({ ...prev, email: undefined }));
      setStep("emailVerify");
    } else {
      setStep("signup");
    }
  };

  return (
    <>
      {step === "signup" && (
        <SignupForm
          initial={signupData}
          onNext={handleSignupNext}
          onFindAccount={onFindAccount}
          onBack={onBack}
        />
      )}

      {step === "emailVerify" && (
        <EmailVerify
          onNext={handleEmailNext}
          onFindAccount={onFindAccount}
        />
      )}

      {step === "birth" && (
        <AuthBirth name={signupData.nickname} onNext={handleBirthNext} />
      )}

      {step === "goalTime" && (
        <AuthGoalTime name={signupData.nickname} onNext={handleGoalNext} />
      )}
    </>
  );
};

export default SignupFlow;