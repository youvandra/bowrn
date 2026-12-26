import { Check, ChevronDown } from "lucide-react";
import { type KeyboardEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";
import { CONTROL } from "./Field.tsx";

interface Option<T extends string> {
  value: T;
  name: string;
  picture?: ReactNode;
}

interface ChoiceProps<T extends string> {
  label: string;
  options: readonly Option<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Belongs to the field beside it, so its name is only read aloud and it is as wide as its words. */
  isSmall?: boolean;
}

const LETTERS_MS = 700;

/** One out of several things. It stays focused while its list is open, so a screen reader and the arrow keys follow. */
export function Choice<T extends string>({
  label,
  options,
  value,
  onChange,
  isSmall = false,
}: ChoiceProps<T>) {
  const id = useId();
  const [isOpen, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const letters = useRef({ text: "", at: 0 });
  const chosen = options.findIndex((option) => option.value === value);

  useEffect(() => {
    if (isOpen) list.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [isOpen, active]);

  const open = () => {
    setActive(Math.max(chosen, 0));
    setOpen(true);
  };
  const pick = (index: number) => {
    setOpen(false);
    const option = options[index];
    if (option && option.value !== value) onChange(option.value);
  };
  /** Letters lead to the first name that begins with them. */
  const search = (key: string, at: number) => {
    const { text, at: last } = letters.current;
    const wanted = (at - last < LETTERS_MS ? text : "") + key.toLowerCase();
    letters.current = { text: wanted, at };
    const found = options.findIndex(({ name }) => name.toLowerCase().startsWith(wanted));
    if (found >= 0) setActive(found);
  };
  const press = (event: KeyboardEvent) => {
    const { key } = event;
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const last = options.length - 1;
    const keys: Record<string, () => void> = {
      ArrowDown: () => (isOpen ? setActive(Math.min(active + 1, last)) : open()),
      ArrowUp: () => (isOpen ? setActive(Math.max(active - 1, 0)) : open()),
      Enter: () => (isOpen ? pick(active) : open()),
      " ": () => (isOpen ? pick(active) : open()),
      ...(isOpen && { Home: () => setActive(0), End: () => setActive(last), Escape: () => setOpen(false) }),
    };
    const job = keys[key];
    if (job) {
      event.preventDefault();
      job();
    } else if (key.length === 1) {
      if (!isOpen) open();
      search(key, event.timeStamp);
    }
  };

  return (
    <div className={isSmall ? "appear relative" : "relative grid gap-1.5"}>
      <span id={`${id}-label`} className={isSmall ? "sr-only" : "font-medium"}>
        {label}
      </span>
      <button
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={`${id}-list`}
        aria-labelledby={`${id}-label`}
        aria-activedescendant={isOpen ? `${id}-${active}` : undefined}
        onClick={() => (isOpen ? setOpen(false) : open())}
        onKeyDown={press}
        onBlur={() => setOpen(false)}
        className={`${CONTROL} flex w-full items-center gap-3 px-4 text-left`}
      >
        {options[chosen]?.picture}
        <span className="flex-1 whitespace-nowrap">{options[chosen]?.name}</span>
        <ChevronDown
          className={`size-5 shrink-0 text-ink-2 transition-transform duration-150 ${isOpen ? "rotate-180" : ""}`}
          aria-hidden
        />
      </button>
      {isOpen && (
        <div
          ref={list}
          id={`${id}-list`}
          role="listbox"
          tabIndex={-1}
          aria-labelledby={`${id}-label`}
          // The button keeps the focus, or the list would close before the choice is made.
          onPointerDown={(event) => event.preventDefault()}
          onMouseDown={(event) => event.preventDefault()}
          className="appear absolute top-full right-0 z-20 mt-2 max-h-80 min-w-full overflow-y-auto rounded-control border border-line bg-surface p-1.5 shadow-plate"
        >
          {options.map(({ value: option, name, picture }, index) => (
            // biome-ignore lint/a11y/useKeyWithClickEvents: the button above has the keys.
            <div
              key={option}
              id={`${id}-${index}`}
              role="option"
              tabIndex={-1}
              aria-selected={index === chosen}
              onPointerMove={() => setActive(index)}
              onClick={() => pick(index)}
              className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-control px-3 ${index === active ? "bg-sunken" : ""}`}
            >
              {picture}
              <span className="flex-1 whitespace-nowrap">{name}</span>
              <Check
                className={`size-5 shrink-0 text-green ${index === chosen ? "" : "invisible"}`}
                aria-hidden
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
