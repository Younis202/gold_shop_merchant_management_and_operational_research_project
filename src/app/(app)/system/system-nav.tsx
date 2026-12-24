"use client";

import { useEffect, useState } from "react";

/** تنقّل أقسام النظام: القسم اللي قدام عينك هو المظلّل، مش أول واحد دايمًا. */
export function SystemNav({ items }: { items: { id: string; label: string }[] }) {
  const [active, setActive] = useState(items[0]?.id);

  useEffect(() => {
    const sections = items
      .map((i) => document.getElementById(i.id))
      .filter((el): el is HTMLElement => el !== null);
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setActive(entry.target.id);
        }
      },
      // الشريط اللي في أول الشاشة هو اللي بيحدد «إحنا فين»
      { rootMargin: "-12% 0px -72% 0px" },
    );
    sections.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [items]);

  return (
    <nav
      aria-label="أقسام النظام"
      className="sticky top-0 h-fit rounded-[18px] bg-white p-3 shadow-[0_1px_2px_rgba(0,0,0,0.03)] max-lg:flex max-lg:flex-wrap max-lg:gap-1.5"
    >
      {items.map((item) => (
        <a
          key={item.id}
          href={`#${item.id}`}
          aria-current={active === item.id ? "true" : undefined}
          className={`flex min-h-11 items-center rounded-[10px] px-3.5 text-[16px] font-bold transition-colors duration-150 ${
            active === item.id ? "bg-[#111] text-white" : "text-ink2 hover:bg-[#f3f3f1] hover:text-ink"
          }`}
        >
          {item.label}
        </a>
      ))}
    </nav>
  );
}
