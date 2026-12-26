const groupsOf = (address: string) => address.match(/.{1,4}/g) ?? [];

/**
 * Every character counts, so all of them are shown, in groups that can be compared one by one. Next to
 * an address it could be mistaken for, the groups that differ are marked.
 */
export function FullAddress({ address, unlike }: { address: string; unlike?: string | undefined }) {
  const others = unlike && groupsOf(unlike);
  return (
    <p className="font-mono leading-7">
      <span className="sr-only">{address}</span>
      <span aria-hidden>
        {groupsOf(address).map((group, place) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: a group is its place in the address
          <span key={place}>
            <span className={others && others[place] !== group ? "rounded-plate bg-amber/45" : undefined}>
              {group}
            </span>{" "}
          </span>
        ))}
      </span>
    </p>
  );
}
