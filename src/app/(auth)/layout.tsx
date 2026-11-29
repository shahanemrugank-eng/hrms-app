export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh place-items-center bg-muted/40 p-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex items-center justify-center gap-2 font-semibold">
          <span className="grid size-8 place-items-center rounded-md bg-primary text-xs text-primary-foreground">
            HR
          </span>
          HRMS
        </div>
        {children}
      </div>
    </div>
  );
}
