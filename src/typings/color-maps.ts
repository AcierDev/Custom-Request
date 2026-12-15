import { ItemDesigns } from "./types";
import { appPath } from "../lib/appPaths.ts";

export const COASTAL_COLORS: Record<number, { hex: string; name: string }> = {
  1: { hex: "#B0744A", name: "Santa Fe" },
  2: { hex: "#C18F6A", name: "Antique Brass" },
  3: { hex: "#D1AA8A", name: "Tan" },
  4: { hex: "#BEAF99", name: "Malta" },
  5: { hex: "#A9B4A5", name: "Bud" },
  6: { hex: "#92A099", name: "Pewter" },
  7: { hex: "#849290", name: "Oslo Gray" },
  8: { hex: "#6E7F83", name: "Sirocco" },
  10: { hex: "#77919D", name: "Gothic" },
  11: { hex: "#7C9DAD", name: "Gumbo" },
  12: { hex: "#567E8B", name: "Smalt Blue" },
  13: { hex: "#3E6974", name: "William" },
  14: { hex: "#194A51", name: "Blue Dianne" },
  15: { hex: "#1C424E", name: "Blue Dianne" },
  16: { hex: "#21394B", name: "Nile Blue" },
};

export const FADE_TO_FIVE_COLORS: Record<
  number,
  { hex: string; name: string }
> = {
  1: { hex: "#21394B", name: "Nile Blue" },
  2: { hex: "#1C424E", name: "Blue Dianne" },
  3: { hex: "#194A51", name: "Blue Dianne" },
  4: { hex: "#3E6974", name: "William" },
  5: { hex: "#567E8B", name: "Smalt Blue" },
  6: { hex: "#7C9DAD", name: "Gumbo" },
  7: { hex: "#77919D", name: "Gothic" },
  8: { hex: "#6E7F83", name: "Sirocco" },
  9: { hex: "#849290", name: "Oslo Gray" },
  10: { hex: "#92A099", name: "Pewter" },
  11: { hex: "#A9B4A5", name: "Bud" },
  12: { hex: "#92A099", name: "Pewter" },
  13: { hex: "#849290", name: "Oslo Gray" },
  14: { hex: "#6E7F83", name: "Sirocco" },
  15: { hex: "#77919D", name: "Gothic" },
  16: { hex: "#7C9DAD", name: "Gumbo" },
  17: { hex: "#567E8B", name: "Smalt Blue" },
  18: { hex: "#3E6974", name: "William" },
  19: { hex: "#194A51", name: "Blue Dianne" },
  20: { hex: "#1C424E", name: "Blue Dianne" },
  21: { hex: "#21394B", name: "Nile Blue" },
};

export const LAWYER_COLORS: Record<number, { hex: string; name: string }> = {
  1: { hex: "#C6CACA", name: "Santa Fe" },
  2: { hex: "#A0A5A7", name: "Antique Brass" },
  3: { hex: "#7F8486", name: "Tan" },
  8: { hex: "#6E7F83", name: "Sirocco" },
  10: { hex: "#77919D", name: "Gothic" },
  11: { hex: "#7C9DAD", name: "Gumbo" },
  12: { hex: "#567E8B", name: "Smalt Blue" },
  13: { hex: "#3E6974", name: "William" },
  14: { hex: "#194A51", name: "Blue Dianne" },
  15: { hex: "#1C424E", name: "Blue Dianne" },
  16: { hex: "#21394B", name: "Nile Blue" },
};

export const AMBER_COLORS: Record<number, { hex: string; name: string }> = {
  1: { hex: "#4F3426", name: "Saddle" },
  2: { hex: "#714531", name: "Old Copper" },
  3: { hex: "#824E37", name: "Ironstone" },
  4: { hex: "#92573D", name: "Potters Clay" },
  5: { hex: "#B46848", name: "Santa Fe" },
  6: { hex: "#AD7C68", name: "Coral Tree" },
  7: { hex: "#AA8778", name: "Sandrift" },
  8: { hex: "#A79187", name: "Sandrift" },
  9: { hex: "#A0A5A7", name: "Edward" },
  10: { hex: "#C0C3C4", name: "Silver Sand" },
  11: { hex: "#D0D2D3", name: "Quill Gray" },
  12: { hex: "#DFE1E2", name: "Bon Jour" },
  13: { hex: "#FFFFFF", name: "White" },
};

export const FOREST_COLORS: Record<number, { hex: string; name: string }> = {
  1: { hex: "#000000", name: "Black" },
  2: { hex: "#271A14", name: "Oil" },
  3: { hex: "#4F3426", name: "Saddle" },
  4: { hex: "#4F3C31", name: "Rock" },
  5: { hex: "#4F463C", name: "Tundora" },
  6: { hex: "#4D5346", name: "Gray Asparagus" },
  7: { hex: "#7D8575", name: "Friar Gray" },
  8: { hex: "#A9B4A5", name: "Bud" },
  9: { hex: "#A4ADA6", name: "Edward" },
  10: { hex: "#A0A5A7", name: "Edward" },
  11: { hex: "#BDC0C3", name: "Silver Sand" },
  12: { hex: "#DCDEE0", name: "Alto" },
  13: { hex: "#FFFFFF", name: "White" },
};

export const ELEMENTAL_COLORS: Record<number, { hex: string; name: string }> = {
  1: { hex: "#44484D", name: "Mako" },
  2: { hex: "#63686D", name: "Shuttle Gray" },
  3: { hex: "#72777C", name: "Pale Sky" },
  4: { hex: "#A0A5A7", name: "Edward" },
  5: { hex: "#B5B3A8", name: "Nomad" },
  6: { hex: "#CCC1AA", name: "Vanilla" },
  7: { hex: "#E4CEAC", name: "Pancho" },
  8: { hex: "#DCBD92", name: "Calico" },
  9: { hex: "#D2B084", name: "Tan" },
  10: { hex: "#C19763", name: "Twine" },
};

export const WINTER_COLORS: Record<number, { hex: string; name: string }> = {
  1: { hex: "#015D87", name: "Mako" },
  2: { hex: "#017ca7", name: "Shuttle Gray" },
  3: { hex: "#289ec4", name: "Pale Sky" },
  4: { hex: "#89c6df", name: "Edward" },
  5: { hex: "#b7dfe8", name: "Nomad" },
  6: { hex: "#89c6df", name: "Vanilla" },
  7: { hex: "#289ec4", name: "289ec4" },
  8: { hex: "#017ca7", name: "Calico" },
  9: { hex: "#015D87", name: "Tan" },
};

export const AUTUMN_COLORS: Record<number, { hex: string; name: string }> = {
  1: { hex: "#A82E33", name: "Mako" },
  2: { hex: "#C33A36", name: "Shuttle Gray" },
  3: { hex: "#E16F3E", name: "Pale Sky" },
  4: { hex: "#EC8430", name: "Edward" },
  5: { hex: "#F4A045", name: "Nomad" },
  6: { hex: "#EC8430", name: "Vanilla" },
  7: { hex: "#E16F3E", name: "289ec4" },
  8: { hex: "#C33A36", name: "Calico" },
  9: { hex: "#A82E33", name: "Tan" },
};

export const SAPHIRE_COLORS: Record<number, { hex: string; name: string }> = {
  1: { hex: "#D9ED92", name: "Mindaro" },
  2: { hex: "#B5E48C", name: "Feijoa" },
  3: { hex: "#99D98C", name: "Feijoa" },
  4: { hex: "#76C893", name: "De York" },
  5: { hex: "#52B69A", name: "Tradewind" },
  6: { hex: "#34A0A4", name: "Keppel" },
  7: { hex: "#168AAD", name: "Eastern Blue" },
  8: { hex: "#1A759F", name: "Matisse" },
  9: { hex: "#1E6091", name: "Matisse" },
  10: { hex: "#184E77", name: "Chathams Blue" },
};

export const SPECTRUM_COLORS: Record<number, { hex: string; name: string }> = {
  1: { hex: "#01717E", name: "Mindaro" },
  2: { hex: "#08808E", name: "Feijoa" },
  3: { hex: "#4DA6B2", name: "Feijoa" },
  4: { hex: "#7DC1CB", name: "De York" },
  5: { hex: "#A6D0D6", name: "Tradewind" },
  6: { hex: "#BEC1C3", name: "Keppel" },
  7: { hex: "#D4D8D7", name: "Eastern Blue" },
  8: { hex: "#BEC1C3", name: "Keppel" },
  9: { hex: "#BDB4D4", name: "Chathams Blue" },
  10: { hex: "#AFA5C7", name: "Matisse" },
  11: { hex: "#968DB8", name: "Matisse" },
  12: { hex: "#716998", name: "Chathams Blue" },
  13: { hex: "#4D426E", name: "Chathams Blue" },
};

export const ABYSS_COLORS: Record<number, { hex: string; name: string }> = {
  1: { hex: "#22394A", name: "Nile Blue" },
  2: { hex: "#3D5F72", name: "William" },
  3: { hex: "#4B7083", name: "Bismark" },
  4: { hex: "#5B8092", name: "Smalt Blue" },
  5: { hex: "#7C9DAD", name: "Gumbo" },
  6: { hex: "#9FB3B7", name: "Hit Gray" },
  7: { hex: "#B1BEBB", name: "Tower Gray" },
  8: { hex: "#C5C9C0", name: "Kangaroo" },
  9: { hex: "#EEE0CA", name: "Almond" },
  10: { hex: "#EFE5D3", name: "Parchment" },
  11: { hex: "#EEE0CA", name: "Almond" },
  12: { hex: "#C5C9C0", name: "Kangaroo" },
  13: { hex: "#B1BEBB", name: "Tower Gray" },
  14: { hex: "#9FB3B7", name: "Hit Gray" },
  15: { hex: "#7C9DAD", name: "Gumbo" },
  16: { hex: "#5B8092", name: "Smalt Blue" },
  17: { hex: "#4B7083", name: "Bismark" },
  18: { hex: "#3D5F72", name: "William" },
  19: { hex: "#22394A", name: "Nile Blue" },
};

export const MIRAGE_COLORS: Record<number, { hex: string; name: string }> = {
  1: { hex: "#708D9E", name: "Mindaro" },
  2: { hex: "#8095A0", name: "Feijoa" },
  3: { hex: "#80969D", name: "Feijoa" },
  4: { hex: "#90A0A6", name: "De York" },
  5: { hex: "#A6A69B", name: "Tradewind" },
  6: { hex: "#B1A290", name: "Keppel" },
  7: { hex: "#B3A491", name: "Eastern Blue" },
  8: { hex: "#A79582", name: "Matisse" },
  9: { hex: "#A18D7D", name: "Matisse" },
};

export const TIMBERLINE_COLORS: Record<number, { hex: string; name: string }> =
  {
    1: { hex: "#4F3426", name: "Saddle" },
    2: { hex: "#715243", name: "Tobacco Brown" },
    3: { hex: "#967A6A", name: "Almond Frost" },
    4: { hex: "#A58C7B", name: "Donkey Brown" },
    5: { hex: "#BBA595", name: "Thatch" },
    6: { hex: "#CBB9AB", name: "Vanilla" },
    7: { hex: "#D9CDC3", name: "Wafer" },
    8: { hex: "#CBB9AB", name: "Wafer" },
    9: { hex: "#BBA595", name: "Wafer" },
    10: { hex: "#A58C7B", name: "Wafer" },
    11: { hex: "#967A6A", name: "Wafer" },
    12: { hex: "#715243", name: "Wafer" },
    13: { hex: "#4F3426", name: "Wafer" },
  };

export const ALOE_COLORS: Record<number, { hex: string; name: string }> = {
  1: { hex: "#C6D5C9", name: "Sea Mist" },
  2: { hex: "#AAC2B3", name: "Spring Rain" },
  3: { hex: "#91AF9D", name: "Pewter" },
  4: { hex: "#7D9B89", name: "Spanish Green" },
  5: { hex: "#61826C", name: "Viridian Green" },
  6: { hex: "#4F6A56", name: "Finlandia" },
  7: { hex: "#3D5541", name: "Tom Thumb" },
};

export const AMETHYST_COLORS: Record<number, { hex: string; name: string }> = {
  1: { hex: "#B0D9E8", name: "Regent St Blue" },
  2: { hex: "#80BFD7", name: "Half Baked" },
  3: { hex: "#419AB7", name: "Boston Blue" },
  4: { hex: "#006985", name: "Orient" },
  5: { hex: "#6289C6", name: "Danube" },
  6: { hex: "#365496", name: "St Tropaz" },
  7: { hex: "#4E4E8C", name: "Victoria" },
  8: { hex: "#413D6D", name: "Mulled Wine" },
};

export const BRISKET_COLORS: Record<number, { hex: string; name: string }> = {
  1: { hex: "#F5E0BE", name: "Brisket 1" },
  2: { hex: "#E7BF95", name: "Brisket 2" },
  3: { hex: "#D99D6B", name: "Brisket 3" },
  4: { hex: "#CE8C68", name: "Brisket 4" },
  5: { hex: "#C37A65", name: "Brisket 5" },
  6: { hex: "#A46D67", name: "Brisket 6" },
  7: { hex: "#855F69", name: "Brisket 7" },
  8: { hex: "#76636F", name: "Brisket 8" },
  9: { hex: "#666775", name: "Brisket 9" },
  10: { hex: "#525E6D", name: "Brisket 10" },
  12: { hex: "#304758", name: "Brisket 12" },
  13: { hex: "#21394B", name: "Brisket 13" },
};

export const NEVADA_COLORS: Record<number, { hex: string; name: string }> = {
  1: { hex: "#F6EEDD", name: "Nevada 1" },
  2: { hex: "#EDD3B1", name: "Nevada 2" },
  3: { hex: "#E2A573", name: "Nevada 3" },
  4: { hex: "#D4743B", name: "Nevada 4" },
  5: { hex: "#BA5D32", name: "Nevada 5" },
  6: { hex: "#8D4628", name: "Nevada 6" },
  7: { hex: "#723B24", name: "Nevada 7" },
  8: { hex: "#573020", name: "Nevada 8" },
  9: { hex: "#41281B", name: "Nevada 9" },
  10: { hex: "#2B1F16", name: "Nevada 10" },
};

export const MINT_COLORS: Record<number, { hex: string; name: string }> = {
  1: { hex: "#0C6170", name: "Mint 1" },
  2: { hex: "#1D9497", name: "Blue Chill" },
  3: { hex: "#37BEB0", name: "Mint 3" },
  4: { hex: "#5ACDC4", name: "Downy" },
  5: { hex: "#81D9D4", name: "Bermuda" },
  6: { hex: "#ACE6E2", name: "Powder Blue" },
  7: { hex: "#DBF5F0", name: "Mint 7" },
  8: { hex: "#ACE6E2", name: "Powder Blue" },
  9: { hex: "#81D9D4", name: "Bermuda" },
  10: { hex: "#5ACDC4", name: "Downy" },
  11: { hex: "#37BEB0", name: "Mint 3" },
  12: { hex: "#1D9497", name: "Blue Chill" },
  13: { hex: "#0C6170", name: "Mint 1" },
};

export const DESIGN_COLORS: Record<
  ItemDesigns,
  Record<number, { hex: string; name: string }>
> = {
  [ItemDesigns.Custom]: {},
  [ItemDesigns.Coastal]: COASTAL_COLORS,
  [ItemDesigns.Tidal]: LAWYER_COLORS,
  [ItemDesigns.Amber]: AMBER_COLORS,
  [ItemDesigns.Elemental]: ELEMENTAL_COLORS,
  [ItemDesigns.Sapphire]: SAPHIRE_COLORS,
  [ItemDesigns.Amethyst]: AMETHYST_COLORS,
  [ItemDesigns.Timberline]: TIMBERLINE_COLORS,
  [ItemDesigns.Aloe]: ALOE_COLORS,
  [ItemDesigns.Oceanic_Harmony]: FADE_TO_FIVE_COLORS,
  [ItemDesigns.Winter]: WINTER_COLORS,
  [ItemDesigns.Forest]: FOREST_COLORS,
  [ItemDesigns.Autumn]: AUTUMN_COLORS,
  [ItemDesigns.Mirage]: MIRAGE_COLORS,
  [ItemDesigns.Spectrum]: SPECTRUM_COLORS,
  [ItemDesigns.Abyss]: ABYSS_COLORS,
  [ItemDesigns.Brisket]: BRISKET_COLORS,
  [ItemDesigns.Nevada]: NEVADA_COLORS,
  [ItemDesigns.Mint]: MINT_COLORS,
};

export const DESIGN_IMAGES: Record<ItemDesigns, string> = {
  [ItemDesigns.Custom]: appPath("/images/designs/custom.png"),
  [ItemDesigns.Abyss]: appPath("/images/designs/abyss.webp"),
  [ItemDesigns.Aloe]: appPath("/images/designs/aloe.webp"),
  [ItemDesigns.Amber]: appPath("/images/designs/amber.webp"),
  [ItemDesigns.Autumn]: appPath("/images/designs/autumn.webp"),
  [ItemDesigns.Coastal]: appPath("/images/designs/coastal.webp"),
  [ItemDesigns.Elemental]: appPath("/images/designs/elemental.webp"),
  [ItemDesigns.Forest]: appPath("/images/designs/forest.webp"),
  [ItemDesigns.Oceanic_Harmony]: appPath("/images/designs/ft5.webp"),
  [ItemDesigns.Mirage]: appPath("/images/designs/mirage.webp"),
  [ItemDesigns.Sapphire]: appPath("/images/designs/sapphire.webp"),
  [ItemDesigns.Amethyst]: appPath("/images/designs/amethyst.webp"),
  [ItemDesigns.Spectrum]: appPath("/images/designs/spectrum.webp"),
  [ItemDesigns.Tidal]: appPath("/images/designs/tidal.webp"),
  [ItemDesigns.Timberline]: appPath("/images/designs/timberline.webp"),
  [ItemDesigns.Winter]: appPath("/images/designs/winter.webp"),
  [ItemDesigns.Brisket]: appPath("/images/designs/brisket.webp"),
  [ItemDesigns.Nevada]: appPath("/images/designs/nevada.webp"),
  [ItemDesigns.Mint]: appPath("/images/designs/mint.webp"),
};
