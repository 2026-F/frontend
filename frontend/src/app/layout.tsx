import type { Metadata } from "next";
import "pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css";
import "./globals.css";
import Header from "@/components/Header";
import BottomNav from "@/components/BottomNav";

export const metadata: Metadata = {
  title: "Artbid — 실시간 온라인 미술품 경매",
  description:
    "위탁 작품을 프리뷰로 감상하고, 라이브 스트리밍과 3D로 살펴본 뒤 실시간으로 입찰하는 웹앱입니다.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko">
      <body className="min-h-screen bg-canvas font-sans antialiased">
        <div className="relative mx-auto min-h-screen w-full max-w-[390px] bg-white shadow-[0_0_18px_rgba(0,0,0,0.05)]">
          <Header />
          <main className="min-h-screen pb-[62px]">{children}</main>
          <BottomNav />
        </div>
      </body>
    </html>
  );
}
