/** Marks the screening steps, so Calm settings never change how they run. */
export default function IntakeLayout({ children }: { children: React.ReactNode }) {
  return <div className="screening" style={{ display: "contents" }}>{children}</div>;
}
