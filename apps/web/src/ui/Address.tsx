const groupsOf = (address: string) => address.match(/.{1,4}/g) ?? [];

/**
 * Every character counts, so all of them are shown, in groups that can be compared one by one. Next to
 * an address it could be mistaken for, the groups that differ are marked. One press selects all of it, and what is
 * copied is the address alone: the room between the groups is not text.
 */
export function FullAddress({ address, unlike }: { address: string; unlike?: string | undefined }) {
  const others = unlike && groupsOf(unlike);
  return (
    <p className="font-mono leading-7">
      <span className="sr-only select-none">{address}</span>
      <span aria-hidden className="select-all">
        {groupsOf(address).map((group, place) => (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: a group is its place in the address
            key={place}
            className={`mr-[1ch] inline-block ${others && others[place] !== group ? "rounded-plate bg-amber/45" : ""}`}
          >
            {group}
          </span>
        ))}
      </span>
    </p>
  );
}
