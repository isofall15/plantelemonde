// @vitest-environment node
// Contrôle et ré-encodage des photos reçues : signature binaire, fichiers piégés, EXIF, variantes.
import sharp from "sharp";
import { describe, expect, it } from "vitest";

import { readGpsLocation } from "@/lib/images/exif";
import { processPhoto } from "@/lib/images/process";
import { detectImageFormat, isWholeImage, type ImageFormat } from "@/lib/images/signature";

const image = (width = 64, height = 48) =>
  sharp({ create: { width, height, channels: 3, background: { r: 20, g: 140, b: 60 } } });

const encoders: Record<ImageFormat, () => Promise<Buffer>> = {
  jpeg: () => image().jpeg().toBuffer(),
  png: () => image().png().toBuffer(),
  webp: () => image().webp().toBuffer(),
  avif: () => image().avif().toBuffer(),
};
const formats = Object.keys(encoders) as ImageFormat[];

const bytesOf = (text: string) => new TextEncoder().encode(text);
const followedBy = (file: Uint8Array, rest: Uint8Array) => new Uint8Array(Buffer.concat([file, rest]));

describe("signature binaire", () => {
  it.each(formats)("reconnaît %s", async (format) => {
    expect(detectImageFormat(await encoders[format]())).toBe(format);
  });

  it.each([
    ["un texte nommé .jpg", bytesOf("ceci n'est pas une photo")],
    ["une page HTML", bytesOf("<!doctype html><script>alert(1)</script>")],
    ["un SVG", bytesOf('<svg xmlns="http://www.w3.org/2000/svg"/>')],
    ["un GIF", bytesOf("GIF89a\u0001\u0000\u0001\u0000")],
    ["une archive ZIP", bytesOf("PK\u0003\u0004contenu")],
    ["un fichier vide", new Uint8Array()],
    ["une signature JPEG incomplète", new Uint8Array([0xff, 0xd8])],
    ["un RIFF qui n'est pas du WebP", bytesOf("RIFF\u0004\u0000\u0000\u0000WAVE")],
    ["une photo HEIC", bytesOf("\u0000\u0000\u0000\u0018ftypheic\u0000\u0000\u0000\u0000mif1heic")],
    ["une vidéo MP4", bytesOf("\u0000\u0000\u0000\u0018ftypisom\u0000\u0000\u0000\u0000isommp42")],
  ])("ne reconnaît pas %s", (_name, bytes) => {
    expect(detectImageFormat(bytes)).toBeNull();
  });

  it("reconnaît un AVIF annoncé par une marque compatible seulement", () => {
    expect(detectImageFormat(bytesOf("\u0000\u0000\u0000\u0018ftypmif1\u0000\u0000\u0000\u0000miafavif"))).toBe("avif");
  });

  it("ne lit pas de marque au-delà de la boîte ftyp", () => {
    expect(detectImageFormat(bytesOf("\u0000\u0000\u0000\u0014ftypmif1\u0000\u0000\u0000\u0000miafavif"))).toBeNull();
  });
});

describe("fichier entier", () => {
  it.each(formats)("%s intact", async (format) => {
    expect(isWholeImage(await encoders[format](), format)).toBe(true);
  });

  it("un JPEG progressif, en plusieurs passes, est entier", async () => {
    const file = await image(320, 240).jpeg({ progressive: true }).toBuffer();
    expect(isWholeImage(file, "jpeg")).toBe(true);
  });

  it.each(formats)("%s suivi d'une archive : polyglotte", async (format) => {
    const file = followedBy(await encoders[format](), bytesOf("PK\u0003\u0004 charge utile"));
    expect(isWholeImage(file, format)).toBe(false);
  });

  it.each(formats)("%s suivi d'un script : polyglotte", async (format) => {
    const file = followedBy(await encoders[format](), bytesOf("<?php system($_GET['c']); ?>"));
    expect(isWholeImage(file, format)).toBe(false);
  });

  it.each(formats)("%s tronqué", async (format) => {
    const file = await encoders[format]();
    expect(isWholeImage(file.subarray(0, file.length - 7), format)).toBe(false);
  });

  it.each([
    ["octet hors de tout segment", [0xff, 0xd8, 0x12, 0x34]],
    ["segment de longueur impossible", [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x01]],
    ["longueur de segment absente", [0xff, 0xd8, 0xff, 0xe0, 0x00]],
    ["données sans marqueur de fin", [0xff, 0xd8, 0xff, 0xda, 0x00, 0x02, 0x11, 0x22]],
  ])("JPEG : %s", (_name, bytes) => {
    expect(isWholeImage(new Uint8Array(bytes), "jpeg")).toBe(false);
  });

  it("JPEG : les octets de remplissage, les reprises et les FF échappés ne trompent pas la lecture", () => {
    const file = new Uint8Array([
      0xff, 0xd8, // début
      0xff, 0xff, 0x01, // remplissage, puis marqueur sans contenu
      0xff, 0xda, 0x00, 0x02, // début des données
      0x11, 0xff, 0x00, 0x22, 0xff, 0xd3, 0x33, // FF échappé, point de reprise
      0xff, 0xd9, // fin
    ]);
    expect(isWholeImage(file, "jpeg")).toBe(true);
  });

  it("WebP : un octet d'alignement est admis après une taille impaire", () => {
    const file = new Uint8Array(14);
    file.set(bytesOf("RIFF"));
    new DataView(file.buffer).setUint32(4, 5, true);
    expect(isWholeImage(file, "webp")).toBe(true);
  });

  describe("AVIF", () => {
    const box = (type: string, payload = 0, size = 8 + payload) => {
      const bytes = new Uint8Array(8 + payload);
      new DataView(bytes.buffer).setUint32(0, size);
      bytes.set(bytesOf(type), 4);
      return bytes;
    };
    const longBox = (high: number, low: number) => {
      const bytes = new Uint8Array(20);
      const view = new DataView(bytes.buffer);
      view.setUint32(0, 1);
      bytes.set(bytesOf("mdat"), 4);
      view.setUint32(8, high);
      view.setUint32(12, low);
      return bytes;
    };
    const file = (...boxes: Uint8Array[]) => new Uint8Array(Buffer.concat(boxes));

    it.each([
      ["boîtes connues", file(box("ftyp", 8), box("meta", 4), box("mdat", 32)), true],
      ["taille sur 64 bits", file(box("ftyp", 8), longBox(0, 20)), true],
      ["taille sur 64 bits démesurée", file(box("ftyp", 8), longBox(1, 20)), false],
      ["taille sur 64 bits trop courte", file(box("ftyp", 8), longBox(0, 4)), false],
      ["taille sur 64 bits absente", file(box("ftyp", 8), box("mdat", 4, 1)), false],
      ["boîte inconnue", file(box("ftyp", 8), box("evil", 4)), false],
      ["boîte « jusqu'à la fin »", file(box("ftyp", 8), box("mdat", 12, 0)), false],
      ["boîte qui dépasse le fichier", file(box("ftyp", 8), box("mdat", 4, 4096)), false],
    ])("%s", (_name, bytes, whole) => {
      expect(isWholeImage(bytes, "avif")).toBe(whole);
    });
  });
});

/** Un bloc EXIF minimal : un répertoire qui pointe vers un répertoire GPS de quatre étiquettes. */
function exifBlock(options: {
  little?: boolean;
  prefix?: boolean;
  latitude?: [number, number, number];
  longitude?: [number, number, number];
  north?: string;
  east?: string;
  denominator?: number;
  gps?: boolean;
  type?: number;
  magic?: number;
  order?: number;
}) {
  const {
    little = true,
    prefix = true,
    latitude = [12, 55, 24],
    longitude = [16, 44, 35],
    north = "N",
    east = "W",
    denominator = 1,
    gps = true,
    type = 5,
    magic = 42,
  } = options;
  const tiff = new Uint8Array(140);
  const view = new DataView(tiff.buffer);
  view.setUint16(0, options.order ?? (little ? 0x4949 : 0x4d4d));
  view.setUint16(2, magic, little);
  view.setUint32(4, 8, little);

  // Répertoire principal : une seule étiquette.
  view.setUint16(8, 1, little);
  view.setUint16(10, gps ? 0x8825 : 0x010f, little);
  view.setUint16(12, 4, little);
  view.setUint32(14, 1, little);
  view.setUint32(18, 26, little);

  view.setUint16(26, 4, little);
  const entry = (index: number, tag: number, kind: number, count: number) => {
    const at = 28 + index * 12;
    view.setUint16(at, tag, little);
    view.setUint16(at + 2, kind, little);
    view.setUint32(at + 4, count, little);
    return at + 8;
  };
  const rationals = (at: number, values: number[]) =>
    values.forEach((value, index) => {
      view.setUint32(at + index * 8, value, little);
      view.setUint32(at + index * 8 + 4, denominator, little);
    });

  view.setUint8(entry(0, 1, 2, 2), north.charCodeAt(0));
  view.setUint32(entry(1, 2, type, 3), 84, little);
  view.setUint8(entry(2, 3, 2, 2), east.charCodeAt(0));
  view.setUint32(entry(3, 4, type, 3), 108, little);
  rationals(84, latitude);
  rationals(108, longitude);

  return prefix ? new Uint8Array(Buffer.concat([bytesOf("Exif\u0000\u0000"), tiff])) : tiff;
}

describe("position GPS de l'EXIF", () => {
  it.each([
    ["petit-boutiste", {}],
    ["gros-boutiste", { little: false }],
    ["sans le préfixe « Exif »", { prefix: false }],
  ])("lue dans un bloc %s", (_name, options) => {
    const location = readGpsLocation(exifBlock(options));
    expect(location?.latitude).toBeCloseTo(12.9233, 3);
    expect(location?.longitude).toBeCloseTo(-16.7431, 3);
  });

  it.each([
    ["sud et est", { north: "S", east: "E" }, -1, 1],
    ["nord et est", { north: "N", east: "E" }, 1, 1],
  ])("signée d'après les hémisphères : %s", (_name, options, latitude, longitude) => {
    const location = readGpsLocation(exifBlock(options));
    expect(Math.sign(location!.latitude)).toBe(latitude);
    expect(Math.sign(location!.longitude)).toBe(longitude);
  });

  it.each([
    ["pas de répertoire GPS", exifBlock({ gps: false })],
    ["hémisphère illisible", exifBlock({ north: "?" })],
    ["angle d'un autre type", exifBlock({ type: 3 })],
    ["dénominateur nul", exifBlock({ denominator: 0 })],
    ["latitude impossible", exifBlock({ latitude: [91, 0, 0] })],
    ["longitude impossible", exifBlock({ longitude: [181, 0, 0] })],
    ["position 0, 0", exifBlock({ latitude: [0, 0, 0], longitude: [0, 0, 0] })],
    ["ordre des octets inconnu", exifBlock({ order: 0x1234 })],
    ["nombre magique faux", exifBlock({ magic: 7 })],
    ["bloc coupé", exifBlock({}).subarray(0, 60)],
    ["bloc vide", new Uint8Array()],
  ])("absente : %s", (_name, block) => {
    expect(readGpsLocation(block)).toBeNull();
  });

  it("absente quand une étiquette attendue manque", () => {
    const block = exifBlock({ prefix: false });
    // Le répertoire GPS annonce trois étiquettes : la dernière, la longitude, disparaît.
    new DataView(block.buffer, block.byteOffset).setUint16(26, 3, true);
    expect(readGpsLocation(block)).toBeNull();
  });
});

describe("processPhoto", () => {
  const gps = {
    IFD0: { Make: "AppareilDAwa", Model: "Telephone" },
    IFD3: {
      GPSLatitudeRef: "N",
      GPSLatitude: "12/1 55/1 24/1",
      GPSLongitudeRef: "W",
      GPSLongitude: "16/1 44/1 35/1",
    },
  };

  it("lit la position de la photo, puis rend deux variantes sans aucun EXIF", async () => {
    const original = await image(2000, 1000).withExif(gps).jpeg().toBuffer();
    expect((await sharp(original).metadata()).exif).toBeDefined();

    const photo = await processPhoto(original);

    expect(photo.location?.latitude).toBeCloseTo(12.9233, 3);
    expect(photo.location?.longitude).toBeCloseTo(-16.7431, 3);
    for (const variant of [photo.thumbnail, photo.medium]) {
      const metadata = await sharp(variant).metadata();
      expect(metadata.format).toBe("webp");
      expect(metadata.exif).toBeUndefined();
      expect(metadata.xmp).toBeUndefined();
      expect(metadata.iptc).toBeUndefined();
      expect(variant.includes("AppareilDAwa")).toBe(false);
      expect(variant.includes("GPS")).toBe(false);
    }
  });

  it("produit une miniature de 480 px et une moyenne de 960 px de large", async () => {
    const photo = await processPhoto(await image(2000, 1000).jpeg().toBuffer());

    expect(await sharp(photo.thumbnail).metadata()).toMatchObject({ width: 480, height: 240 });
    expect(await sharp(photo.medium).metadata()).toMatchObject({ width: 960, height: 480 });
    expect(photo).toMatchObject({ width: 960, height: 480 });
  });

  it("n'agrandit pas une petite photo", async () => {
    const photo = await processPhoto(await image(300, 200).png().toBuffer());

    expect(await sharp(photo.thumbnail).metadata()).toMatchObject({ width: 300, height: 200 });
    expect(await sharp(photo.medium).metadata()).toMatchObject({ width: 300, height: 200 });
  });

  it("redresse une photo que l'appareil a enregistrée couchée", async () => {
    const lying = await image(2400, 1200).withMetadata({ orientation: 6 }).jpeg().toBuffer();

    const photo = await processPhoto(lying);

    expect(photo).toMatchObject({ width: 960, height: 1920 });
    expect((await sharp(photo.medium).metadata()).orientation).toBeUndefined();
  });

  it("calcule la couleur dominante", async () => {
    const photo = await processPhoto(await image(400, 300).png().toBuffer());

    expect(photo.dominantColor).toMatch(/^#[0-9a-f]{6}$/);
    const [red, green, blue] = [1, 3, 5].map((at) => parseInt(photo.dominantColor.slice(at, at + 2), 16));
    expect(green).toBeGreaterThan(red!);
    expect(green).toBeGreaterThan(blue!);
  });

  it("sans EXIF, ne rend aucune position", async () => {
    expect((await processPhoto(await image().png().toBuffer())).location).toBeNull();
  });

  it.each(formats)("accepte %s et rend du WebP", async (format) => {
    const photo = await processPhoto(await encoders[format]());
    expect((await sharp(photo.medium).metadata()).format).toBe("webp");
  });

  it("refuse un faux JPEG, dont le contenu est du texte", async () => {
    await expect(processPhoto(bytesOf("photo.jpg, mais en fait du texte"))).rejects.toMatchObject({
      code: "UNSUPPORTED_MEDIA_TYPE",
      status: 415,
    });
  });

  it("refuse un fichier de plus de 2 Mo, sans l'ouvrir", async () => {
    await expect(processPhoto(new Uint8Array(2 * 1024 * 1024 + 1))).rejects.toMatchObject({
      code: "PAYLOAD_TOO_LARGE",
      status: 413,
    });
  });

  it.each(formats)("refuse un polyglotte %s", async (format) => {
    const file = followedBy(await encoders[format](), bytesOf("<script>alert(1)</script>"));
    await expect(processPhoto(file)).rejects.toMatchObject({ code: "VALIDATION_FAILED", fields: ["photo"] });
  });

  it("refuse une image dont l'en-tête est illisible", async () => {
    const file = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x02, 0xff, 0xd9]);
    await expect(processPhoto(file)).rejects.toMatchObject({ code: "VALIDATION_FAILED", fields: ["photo"] });
  });

  it("refuse une image dont les pixels sont corrompus, même si sa structure est complète", async () => {
    const intact = await image(800, 600).jpeg().toBuffer();
    const scan = intact.indexOf(Buffer.from([0xff, 0xda]));
    const headerEnd = scan + 2 + intact.readUInt16BE(scan + 2);
    const gutted = Buffer.concat([intact.subarray(0, headerEnd + 4), Buffer.from([0xff, 0xd9])]);
    expect(isWholeImage(gutted, "jpeg")).toBe(true);

    await expect(processPhoto(gutted)).rejects.toMatchObject({ code: "VALIDATION_FAILED", fields: ["photo"] });
  });

  it("refuse une image trop large", async () => {
    const file = await image(6001, 8).png().toBuffer();
    await expect(processPhoto(file)).rejects.toMatchObject({ code: "VALIDATION_FAILED", fields: ["photo"] });
  });

  it("refuse une image trop haute", async () => {
    const file = await image(8, 6001).png().toBuffer();
    await expect(processPhoto(file)).rejects.toMatchObject({ code: "VALIDATION_FAILED", fields: ["photo"] });
  });

  it("refuse un petit fichier qui se déplie en image géante", async () => {
    const bomb = await image(5100, 5100).png({ compressionLevel: 9 }).toBuffer();
    expect(bomb.byteLength).toBeLessThan(2 * 1024 * 1024);

    await expect(processPhoto(bomb)).rejects.toMatchObject({ code: "VALIDATION_FAILED", fields: ["photo"] });
  });
});
