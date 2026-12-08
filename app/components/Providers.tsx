"use client";

import { AuthProvider } from "../contexts/AuthContext";
import OfflineSupport from "./OfflineSupport";
import { ServiceWorkerRegistrar } from "./ServiceWorkerRegistrar";

export default function Providers({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <ServiceWorkerRegistrar />
      <OfflineSupport />
      {children}
    </AuthProvider>
  );
}
