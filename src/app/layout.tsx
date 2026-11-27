import type { Metadata, Viewport } from "next";
import TabBar from "@/components/TabBar";
import { APP } from "@/content/site";
import "./globals.css";

export const metadata: Metadata = {
  title: APP.name,
  description: APP.description,
};

// 모바일 우선 사이트. 노치 영역까지 쓰도록 viewport-fit=cover.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#ffffff",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko">
      <head>
        <link
          rel="stylesheet"
          href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css"
        />
      </head>
      <body>
        <div className="app">{children}</div>
        <TabBar />
      </body>
    </html>
  );
}
