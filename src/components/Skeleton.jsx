import { useEffect, useRef, useState } from "react";

// 불러오는 동안 내용 자리에 보여주는 핑크 칸 (모양·크기는 className / style 로 정한다. 스타일은 global.css 의 .skel)
export const Skeleton = ({ className = "", style, as: Tag = "span" }) => (
  <Tag className={`skel ${className}`} style={style} aria-hidden="true" />
);

// 그림이 다 받아지기 전까지 그 자리를 핑크 스켈레톤으로 보여주는 <img>
// 받아지면(또는 실패하면) 스켈레톤을 뗀다. 이미 받아 둔 그림(캐시)이면 바로 뗀다
export const SkelImg = ({ className = "", onLoad, ...props }) => {
  const ref = useRef(null);
  const [loaded, setLoaded] = useState(false);
  // 그림 주소가 바뀌면 다시 받는 동안 스켈레톤을 보인다. 이미 받아 둔 그림이면 바로 뗀다
  useEffect(() => {
    // 지금 상태를 바로 다음 차례에 읽는다 (그 사이 다 받아졌으면 onLoad 와 같은 결과)
    Promise.resolve().then(() => setLoaded(Boolean(ref.current?.complete && ref.current.naturalWidth)));
  }, [props.src]);
  return (
    <img
      {...props}
      ref={ref}
      className={`${className} ${loaded ? "" : "skel"}`.trim()}
      onLoad={(e) => {
        setLoaded(true);
        onLoad?.(e);
      }}
      onError={() => setLoaded(true)}
    />
  );
};
