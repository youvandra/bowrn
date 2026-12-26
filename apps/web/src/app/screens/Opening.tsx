import { Box } from "../../ui/Box.tsx";

const STEPS = ["Signing your agreement", "Opening your address", "Checking that it accepts USDC"] as const;

export const OpeningScreen = ({ step, isSlow }: { step: number; isSlow: boolean }) => (
  <>
    <Box state="closed" className="aspect-[5/4] w-full md:rounded-card" />
    <div className="px-5 pt-8">
      <h1 className="mb-5 text-title">Opening your address</h1>
      <ol aria-live="polite" className="border-line border-b">
        {STEPS.map((name, index) => (
          <li
            key={name}
            className={`flex justify-between border-line border-t py-3.5 ${index === step ? "font-medium" : "text-ink-2"}`}
          >
            {name}
            <span>{index < step ? "Done" : index === step && "Now"}</span>
          </li>
        ))}
      </ol>
      {isSlow && (
        <p className="mt-4 text-ink-2">
          Slower than usual. You can close this page. We’ll continue when you return.
        </p>
      )}
    </div>
  </>
);
