import { useEffect, useState } from "react";

/* True while `ref` is within `margin` px of the viewport (and for `leaveDelay` ms
   after it leaves, so scrolling back and forth doesn't thrash). Used to create a
   WebGL renderer only when a scene can actually be seen, and release it afterwards. */
export default function useNearViewport(ref, margin = 350, leaveDelay = 1500) {
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") { setNear(true); return undefined; }
    let timer = 0;
    const io = new IntersectionObserver(([entry]) => {
      clearTimeout(timer);
      if (entry.isIntersecting) setNear(true);
      else timer = setTimeout(() => setNear(false), leaveDelay);
    }, { rootMargin: `${margin}px 0px` });
    io.observe(el);
    return () => { clearTimeout(timer); io.disconnect(); };
  }, [ref, margin, leaveDelay]);
  return near;
}
