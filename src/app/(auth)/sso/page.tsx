import { Suspense } from "react";
import { SsoClient } from "./SsoClient";

export const metadata = { title: "Signing in — Assisted Pulse" };

export default function SsoPage() {
  return (
    <Suspense fallback={null}>
      <SsoClient />
    </Suspense>
  );
}
