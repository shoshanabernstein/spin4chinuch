"use client";

import type { CSSProperties } from "react";
import Button from "@/components/ui/Button";
import { Ticket } from "lucide-react";
import fun from "./BuySpinsFun.module.css";

// Gold, blue and white sparkles drifting up through the banner.
const SPARKLES = [
  { left: "6%", top: "78%", "--delay": "0s", "--size": "7px" },
  { left: "38%", top: "88%", "--delay": "1.4s", "--size": "5px", "--color": "#8DB9F4" },
  { left: "55%", top: "70%", "--delay": "2.6s", "--size": "6px", "--color": "#ffffff" },
  { left: "64%", top: "20%", "--delay": "0.7s", "--size": "8px" },
  { left: "90%", top: "82%", "--delay": "3.3s", "--size": "6px", "--color": "#8DB9F4" },
  { left: "22%", top: "30%", "--delay": "4s", "--size": "5px" },
];

export default function BuySpinsHero() {
  return (
    <section className={`relative overflow-hidden rounded-[28px] bg-gradient-to-br from-[#10274a] via-[#17355f] to-[#1f4478] shadow-[0_20px_50px_rgba(16,39,74,.25)] ${fun.rise}`}>

      {/* Slowly turning wheel */}
      <div aria-hidden="true" className="pointer-events-none absolute -right-28 top-1/2 h-[520px] w-[520px] -translate-y-1/2 opacity-[0.12]">
        <div className={`h-full w-full bg-[url('/wheel-watermark.png')] bg-contain bg-center bg-no-repeat ${fun.spinSlow}`} />
      </div>

      {/* Glows */}
      <div aria-hidden="true" className="pointer-events-none absolute -left-24 -top-24 h-72 w-72 rounded-full bg-white/10 blur-3xl" />
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-24 right-40 h-72 w-72 rounded-full bg-[#E7C96D]/15 blur-3xl" />

      {SPARKLES.map((sparkle, index) => (
        <span key={index} aria-hidden="true" className={fun.sparkle} style={sparkle as CSSProperties} />
      ))}

      <div className="relative grid gap-6 p-5 sm:p-6 lg:grid-cols-[1.6fr_300px] lg:p-8">

        {/* LEFT */}
        <div className="flex flex-col justify-center">

          <p className={`text-sm font-semibold uppercase tracking-[0.35em] text-[#9DBFDF] ${fun.rise} ${fun.delay1}`}>
            Spin • Support • Win
          </p>

          <div className={`mt-3 h-1 w-20 rounded-full bg-[#E7C96D] ${fun.rise} ${fun.delay1}`} />

          <h1 className={`mt-4 text-4xl font-black leading-none text-white sm:mt-5 sm:text-5xl lg:text-6xl ${fun.rise} ${fun.delay2}`}>
            Buy <span className={`text-[#F0D47F] ${fun.shimmerText}`}>Spins</span>
          </h1>

          <p className={`mt-3 max-w-md text-base text-[#DBE7F5] sm:mt-4 sm:text-lg ${fun.rise} ${fun.delay3}`}>
            Get ready to win big! Spin our prize wheel, win amazing prizes, and help a child get a Jewish education.
          </p>

          {/* Phones: a small price tag instead of the big price card */}
          <p className={`mt-4 inline-flex w-fit items-center gap-2 rounded-full border border-[#E7C96D]/40 bg-[#E7C96D]/15 px-4 py-1.5 text-sm font-bold text-[#F0D47F] lg:hidden ${fun.rise} ${fun.delay3}`}>
            <Ticket size={15} aria-hidden="true" /> $18 per spin
          </p>

          <div className={`mt-5 flex flex-wrap gap-3 sm:mt-8 sm:gap-4 ${fun.rise} ${fun.delay4}`}>

            <Button
              href="#purchase"
              variant="gold"
              className={`px-8 ${fun.glow} ${fun.shine}`}
            >
              Let&apos;s Spin!
            </Button>

            <a
              href="#prizes"
              className="inline-flex min-h-12 items-center justify-center rounded-full border border-white/30 bg-white/10 px-6 py-3 font-bold text-white transition hover:-translate-y-0.5 hover:bg-white/20 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-200"
            >
              See the Prizes
            </a>

          </div>

        </div>


        {/* RIGHT */}
        <div className={`relative hidden overflow-hidden rounded-[28px] border border-[#E7D7A4] bg-gradient-to-br lg:block from-[#FFFDF6] via-[#FFF8EA] to-[#FFF2CF] py-8 shadow-[0_0_40px_rgba(231,201,109,.35)] ${fun.rise} ${fun.delay3} ${fun.float}`}>

          {/* Decorative Glows */}
          <div className="absolute -right-12 -top-12 h-40 w-40 rounded-full bg-[#F5D77B]/25 blur-3xl" />
          <div className="absolute -left-8 bottom-0 h-24 w-24 rounded-full bg-blue-100/40 blur-2xl" />

          {/* Decorative Ticket */}
          <div className="absolute bottom-4 right-4 opacity-10">
            <Ticket
              size={80}
              strokeWidth={1.5}
              className="text-[#C9A44D]"
            />
          </div>

          <div className="relative flex h-full flex-col items-center justify-center text-center">

            {/* Heading */}
            <div className="flex items-center gap-2">

              <Ticket
                size={16}
                className="text-[#C9A44D]"
              />

              <p className="text-xs font-bold uppercase tracking-[0.35em] text-[#B89032]">
                Price Per Spin
              </p>

            </div>

            {/* Price */}
            <div className="mt-4 text-6xl font-black leading-none text-[#142A52] lg:text-7xl">
              $18
            </div>

            {/* Divider */}
            <div className="mt-4 h-px w-20 bg-gradient-to-r from-transparent via-[#C9A44D] to-transparent" />

            {/* Subtitle */}
            <p className="mt-4 text-sm font-semibold uppercase tracking-[0.25em] text-slate-500">
              Per Spin
            </p>

          </div>

        </div>
      </div>
    </section>
  );
}
