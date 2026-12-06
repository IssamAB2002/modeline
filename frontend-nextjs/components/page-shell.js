export function PageShell({ children }) {
  return (
    <main className="grid min-h-[65vh] content-center justify-items-start px-4 py-16 sm:px-8 lg:px-[8vw]">
      {children}
    </main>
  );
}
