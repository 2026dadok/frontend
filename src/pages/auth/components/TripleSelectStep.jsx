import { useEffect, useRef, useState } from "react";
import AuthLayout2 from "./AuthLayout2";
import { DateSelect } from "./Select";

const TripleSelectStep = ({ title, fields, buttonLabel, onSubmit, validate, invalidMessage }) => {
  const [values, setValues] = useState(
    () => Object.fromEntries(fields.map((f) => [f.label, null]))
  );

  const handleChange = (label, value) => {
    setValues((prev) => ({ ...prev, [label]: value }));
  };

  const handleClick = () => {
    if (validate && !validate(values)) {
      alert(invalidMessage);
      return;
    }
    onSubmit(values);
  };

  // 엔터를 누르면 [다음]/[시작] (고르는 칸·버튼에 초점이 있을 때는 그 칸이 엔터를 처리한다)
  const clickRef = useRef(handleClick);
  useEffect(() => {
    clickRef.current = handleClick;
  });
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== "Enter" || e.isComposing) return;
      if (e.target.closest?.("button, .date-select-wrap, input, textarea, select")) return;
      e.preventDefault();
      clickRef.current();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  return (
    <AuthLayout2
      footer={
        <button className="next-btn" onClick={handleClick}>{buttonLabel}</button>
      }
    >
      <h1>{title}</h1>
      <div className="date-selector">
        {fields.map((f) => (
          <DateSelect
            key={f.label}
            label={f.label}
            options={f.options}
            value={values[f.label]}
            onChange={(v) => handleChange(f.label, v)}
          />
        ))}
      </div>
    </AuthLayout2>
  );
};

export default TripleSelectStep;