"use client";

import { useEffect, useRef, useState } from "react";

const END = 12000;
const MARKS = [0, 2000, 5000, 8000, 10000, END];

/** The hero illustration: a receipt sent from a phone becomes a checked bill. Starts on its final frame. */
export function HeroDemo() {
  const [t, setT] = useState(END);
  const [paused, setPaused] = useState(true);
  const [visible, setVisible] = useState(true);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((es) => setVisible(es[0].intersectionRatio >= 0.4), { threshold: [0, 0.4] });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (paused || !visible || t >= END) return;
    const id = setTimeout(() => setT((x) => Math.min(END, x + 100)), 100);
    return () => clearTimeout(id);
  }, [t, paused, visible]);

  const done = t >= 8000;
  const label = t < 5000 ? "Reading bill" : t < 8000 ? "Human review" : "Bill checked";
  const o = (from: number) => ({ opacity: t >= from ? 1 : 0 });

  return (
    <div className="site-hero-art" ref={ref}>
      <div className="site-hero-stage">
        <div className="site-blob" aria-hidden="true" />
        <div className="site-phone" aria-hidden="true">
          <div className="site-phone-bar">Clerra</div>
          <div className="site-phone-body">
            <div className="site-bubble" style={{ ...o(100), transform: t >= 100 ? "none" : "translateY(6px)" }}>
              <div className="site-mini-receipt">
                <b>ISLAND PRODUCE</b>
                <span className="muted">Bay Street, Bridgetown</span>
                <div className="num row"><span>Tomatoes</span><span>$30.00</span></div>
                <div className="num row"><span>Onions</span><span>$10.00</span></div>
                <div className="num row"><span>VAT</span><span>$7.00</span></div>
                <div className="num row tot"><span>Total</span><span>$47.00</span></div>
              </div>
              <div className="site-bubble-time">10:24 am <span style={o(600)}>✓✓</span></div>
            </div>
          </div>
        </div>
        <div className="site-check" style={o(2000)} aria-live="polite">
          <div className="site-check-head">
            <span className="site-check-badge" style={{ background: done ? "#086653" : "#A9B8B4" }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ opacity: done ? 1 : 0 }}><path d="M5 12l5 5 9-10" /></svg>
            </span>
            {label}
          </div>
          <div className="site-check-name">Island Produce</div>
          <div className="num row" style={o(2000)}><span>Tomatoes</span><span>$30.00</span></div>
          <div className="num row" style={o(3000)}><span>Onions</span><span>$10.00</span></div>
          <div className="num row" style={o(4000)}><span>VAT</span><span>$7.00</span></div>
          <div className="num row site-check-total" style={o(5000)}>
            <span>Total</span>
            <span style={{ borderBottom: `2px solid ${t >= 5000 && t < 8000 ? "#E9AD48" : "transparent"}` }}>$47.00</span>
          </div>
          <div className="site-ready" style={o(10000)}>✓ Ready to import</div>
        </div>
      </div>
      <div className="site-hero-controls">
        <button type="button" onClick={() => (t >= END ? (setT(0), setPaused(false)) : setPaused(!paused))}>{paused || t >= END ? "Play the steps" : "Pause"}</button>
        <button type="button" onClick={() => { const n = MARKS.find((m) => m > t); setT(n ?? END); setPaused(true); }}>Next step</button>
        <button type="button" onClick={() => { setT(END); setPaused(true); }}>Show result</button>
      </div>
      <p className="site-note">Illustration only. Timing doesn&rsquo;t reflect real turnaround.</p>
    </div>
  );
}
