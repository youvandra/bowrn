/** Something that is going on by itself, with a light that shows it. */
export const Live = ({ children }: { children: string }) => (
  <p role="status" className="flex items-center gap-2.5">
    <span className="live size-2.5 shrink-0 rounded-full bg-green" aria-hidden />
    {children}
  </p>
);
