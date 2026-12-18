import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Avatar } from "@/components/ui/avatar";
import { MediaFrame } from "@/components/ui/media-frame";

const base = { src: "/baobab.webp", ratio: "4/3", width: 800, height: 600 } as const;

describe("MediaFrame", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each(["", "   "])("refuse un rendu avec le texte alternatif %j", (alt) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => render(<MediaFrame {...base} alt={alt} />)).toThrow(
      "le texte alternatif (alt) est obligatoire",
    );
  });

  it("refuse un rendu sans texte alternatif, au typage comme à l'exécution", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    // @ts-expect-error `alt` est requis : si cette ligne compile, `npm run typecheck` échoue.
    expect(() => render(<MediaFrame {...base} />)).toThrow("obligatoire");
  });

  it("affiche l'image avec ses dimensions", () => {
    render(<MediaFrame {...base} alt="Un baobab" />);
    const image = screen.getByRole("img", { name: "Un baobab" });
    expect(image).toHaveAttribute("width", "800");
    expect(image).toHaveAttribute("height", "600");
    expect(image).toHaveClass("object-cover");
  });

  it("impose le cadre : rayon de 16 px, bordure, débordement masqué, fond d'attente", () => {
    render(<MediaFrame {...base} alt="Un baobab" />);
    expect(screen.getByRole("img").parentElement).toHaveClass(
      "overflow-hidden",
      "rounded-lg",
      "border",
      "border-border",
      "bg-primary-soft",
    );
  });

  it.each([
    ["1/1", "aspect-square"],
    ["4/3", "aspect-4/3"],
    ["16/9", "aspect-video"],
  ] as const)("applique le ratio %s", (ratio, expected) => {
    render(<MediaFrame {...base} ratio={ratio} alt="Un baobab" />);
    expect(screen.getByRole("img").parentElement).toHaveClass(expected);
  });

  it("charge en différé par défaut", () => {
    render(<MediaFrame {...base} alt="Un baobab" />);
    const image = screen.getByRole("img");
    expect(image).toHaveAttribute("loading", "lazy");
    expect(image).toHaveAttribute("decoding", "async");
    expect(image).not.toHaveAttribute("fetchpriority");
  });

  it("charge immédiatement l'image principale de la page", () => {
    render(<MediaFrame {...base} alt="Un baobab" priority />);
    const image = screen.getByRole("img");
    expect(image).toHaveAttribute("loading", "eager");
    expect(image).toHaveAttribute("decoding", "auto");
    expect(image).toHaveAttribute("fetchpriority", "high");
  });

  it("compose le srcset quand des variantes existent", () => {
    render(
      <MediaFrame
        {...base}
        alt="Un baobab"
        sizes="100vw"
        variants={[
          { src: "/baobab-400.webp", width: 400 },
          { src: "/baobab-800.webp", width: 800 },
        ]}
      />,
    );
    const image = screen.getByRole("img");
    expect(image).toHaveAttribute("srcset", "/baobab-400.webp 400w, /baobab-800.webp 800w");
    expect(image).toHaveAttribute("sizes", "100vw");
  });

  it.each([undefined, []])("n'ajoute ni srcset ni sizes sans variante (%j)", (variants) => {
    render(<MediaFrame {...base} alt="Un baobab" sizes="100vw" variants={variants} />);
    expect(screen.getByRole("img")).not.toHaveAttribute("srcset");
    expect(screen.getByRole("img")).not.toHaveAttribute("sizes");
  });
});

describe("Avatar", () => {
  it("affiche la photo dans un cercle, au ratio 1/1", () => {
    render(<Avatar name="Awa Diatta" src="/awa.webp" size={64} />);
    const image = screen.getByRole("img", { name: "Awa Diatta" });
    expect(image.tagName).toBe("IMG");
    expect(image).toHaveAttribute("width", "64");
    expect(image).toHaveAttribute("height", "64");
    expect(image).toHaveClass("rounded-full", "aspect-square", "object-cover");
  });

  it("affiche les initiales en l'absence de photo, sous le même nom accessible", () => {
    render(<Avatar name="Awa Diatta" />);
    expect(screen.getByRole("img", { name: "Awa Diatta" })).toHaveTextContent("AD");
  });
});

describe("MediaFrame, couleur d'attente", () => {
  const frame = () => screen.getByRole("img").parentElement!;

  it("prend la couleur dominante de la photo en fond, le temps du chargement", () => {
    render(<MediaFrame {...base} alt="Un baobab" placeholderColor="#2e9e65" />);

    expect(frame()).toHaveStyle({ backgroundColor: "#2e9e65" });
  });

  it("garde le fond par défaut sans couleur", () => {
    render(<MediaFrame {...base} alt="Un baobab" />);

    expect(frame().getAttribute("style")).toBeNull();
  });

  it.each(["red", "#fff", "#12345", "url(https://x.test/a.png)", "#2e9e65; position: fixed", "var(--x)", ""])(
    "ignore une valeur qui n'est pas #rrggbb : %j",
    (color) => {
      render(<MediaFrame {...base} alt="Un baobab" placeholderColor={color} />);

      expect(frame().getAttribute("style")).toBeNull();
    },
  );

  it("ignore une couleur absente (null)", () => {
    render(<MediaFrame {...base} alt="Un baobab" placeholderColor={null} />);

    expect(frame().getAttribute("style")).toBeNull();
  });
});
