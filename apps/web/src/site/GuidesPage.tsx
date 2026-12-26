import documents from "virtual:documents";
import { ArrowRight } from "lucide-react";
import { Link } from "react-router";
import { TextPage } from "./Site.tsx";

const GUIDES = documents.filter(({ checkedOn }) => checkedOn);

/** Every question that has a page of its own. */
export const GuidesPage = () => (
  <TextPage title="Guides" lead="USDC on Stellar, one question at a time.">
    <ul className="border-line border-t">
      {GUIDES.map(({ path, title }) => (
        <li key={path} className="border-line border-b">
          <Link
            to={path}
            className="group flex items-center justify-between gap-6 py-5 font-medium text-lead underline-offset-4 hover:underline"
          >
            {title}
            <ArrowRight
              className="size-5 shrink-0 text-ink-2 transition-transform group-hover:translate-x-1"
              aria-hidden
            />
          </Link>
        </li>
      ))}
    </ul>
  </TextPage>
);
