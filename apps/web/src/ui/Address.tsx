/** Every character counts, so all of them are shown, in groups that can be compared one by one. */
export const FullAddress = ({ address }: { address: string }) => (
  <p className="font-mono leading-7">
    <span className="sr-only">{address}</span>
    <span aria-hidden>{address.replace(/.{4}(?=.)/g, "$& ")}</span>
  </p>
);
