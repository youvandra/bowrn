import { ArrowRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "../../ui/Button.tsx";
import { Field } from "../../ui/Field.tsx";
import { PasteButton } from "../../ui/PasteButton.tsx";
import { Turning } from "../../ui/Turning.tsx";
import { Page } from "../Frame.tsx";

interface ImportKeyProps {
  problem: string | undefined;
  isBusy: boolean;
  onChange: () => void;
  onImport: (typed: string) => void;
}

export function ImportKeyScreen({ problem, isBusy, onChange, onImport }: ImportKeyProps) {
  const [typed, setTyped] = useState("");
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (problem) form.current?.querySelector("input")?.focus();
  }, [problem]);
  const change = (text: string) => {
    setTyped(text);
    onChange();
  };
  return (
    <form
      ref={form}
      noValidate
      className="flex flex-1 flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        if (!isBusy) onImport(typed);
      }}
    >
      <Page
        title="Import your key"
        back="/app/signin"
        foot={
          <Button type="submit" disabled={isBusy}>
            {isBusy ? "Checking" : "Import"}
            {isBusy ? <Turning /> : <ArrowRight aria-hidden />}
          </Button>
        }
      >
        <Field
          label="Key"
          hint="For the testnet only. Never use a key that holds real money."
          type="password"
          isCode
          placeholder="S…"
          autoComplete="off"
          spellCheck={false}
          readOnly={isBusy}
          value={typed}
          error={problem}
          onChange={({ target }) => change(target.value)}
          beside={<PasteButton onText={change} />}
        />
      </Page>
    </form>
  );
}
