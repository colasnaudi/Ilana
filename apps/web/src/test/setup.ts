import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// Sans l'option `globals` de vitest, Testing Library ne nettoie pas le DOM tout seul.
afterEach(() => cleanup());
