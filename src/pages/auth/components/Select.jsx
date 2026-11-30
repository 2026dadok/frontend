import { useState, useRef, useEffect } from "react";

export const DateSelect = ({ label, options, value, onChange }) => {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  return (
    <div className="date-select-wrap" ref={wrapRef}>
      <button
        type="button"
        className="date-select"
        onClick={() => setOpen((prev) => !prev)}
      >
        {value ?? label}
      </button>

      {open && (
        <ul className="date-dropdown">
          {options.map((o) => (
            <li
              key={o}
              className="date-dropdown-item"
              onClick={() => {
                onChange(o);
                setOpen(false);
                // 고른 뒤에는 칸에서 초점을 빼서, 엔터를 누르면 칸이 다시 열리지 않고 [다음]으로 넘어가게 한다
                wrapRef.current?.querySelector(".date-select")?.blur();
              }}
            >
              {o}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};