/** Something failed. Read aloud as soon as it appears. */
export const Alert = ({ children }: { children: string | undefined }) => (
  <p role="alert" className="text-danger empty:hidden">
    {children}
  </p>
);
