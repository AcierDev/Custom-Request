import assert from "node:assert/strict";
import test from "node:test";
import {
  SHERWIN_HISTORIC_INTERIOR_COLLECTION,
  configuredPaintMixAnchors,
  isLowesMatchColor,
} from "./paint.ts";

const HISTORIC_INTERIOR_COLLECTION = "Historic Interior Color Wall";
const HISTORIC_EXTERIOR_COLLECTION = "Historic Exterior Color Wall";
const DESIGNER_COLLECTION = "Designer Color Collection";

test("historic collections do not prove Lowe’s counter availability", () => {
  const historicInterior = {
    brand: "Sherwin-Williams",
    retailer: "Sherwin-Williams",
    collections: [DESIGNER_COLLECTION, HISTORIC_INTERIOR_COLLECTION],
  };
  const nonHistoric = {
    brand: "Sherwin-Williams",
    retailer: "Sherwin-Williams",
    collections: [DESIGNER_COLLECTION],
  };
  const historicExterior = {
    brand: "Sherwin-Williams",
    retailer: "Sherwin-Williams",
    collections: [HISTORIC_EXTERIOR_COLLECTION],
  };
  const collectionless = {
    brand: "Sherwin-Williams",
    retailer: "Sherwin-Williams",
  };

  assert.equal(
    SHERWIN_HISTORIC_INTERIOR_COLLECTION,
    HISTORIC_INTERIOR_COLLECTION,
  );
  assert.equal(isLowesMatchColor(historicInterior), false);
  assert.equal(isLowesMatchColor(nonHistoric), false);
  assert.equal(isLowesMatchColor(historicExterior), false);
  assert.equal(isLowesMatchColor(collectionless), false);
});

test("preserves native Lowe's brands and excludes other retailers", () => {
  assert.equal(isLowesMatchColor({ brand: "Valspar", code: "4010-4" }), true);
  assert.equal(
    isLowesMatchColor({
      brand: "HGTV Home by Sherwin-Williams", code: "HGSW6258",
      retailer: "Lowe's",
    }),
    true,
  );
  assert.equal(
    isLowesMatchColor({ brand: "Behr", retailer: "The Home Depot" }),
    false,
  );
  assert.equal(
    isLowesMatchColor({
      brand: "Benjamin Moore",
      retailer: "Benjamin Moore",
    }),
    false,
  );
});

test("does not mutate paint metadata", () => {
  const color = {
    brand: "Sherwin-Williams",
    retailer: "Sherwin-Williams",
    collections: [HISTORIC_INTERIOR_COLLECTION],
  };
  const before = structuredClone(color);

  isLowesMatchColor(color);

  assert.deepEqual(color, before);
});

test("recipe anchors are the two specified Valspar cans, independent of pool extremes", () => {
  const black = { brand: "Valspar", code: "8006-8G", hex: "#22262b", name: "Tuxedo" };
  const white = { brand: "Valspar", code: "7006-24", hex: "#f8f8f3", name: "Ultra White" };
  const unrelated = { ...black, code: "OTHER", hex: "#000000" };
  const dealer = { ...white, retailer: "Independent retailer" };
  const inactive = { ...black, available: false };
  const anchors = configuredPaintMixAnchors([unrelated, inactive, dealer, white, black]);
  assert.equal(anchors.length, 2);
  assert.equal(anchors[0], black);
  assert.equal(anchors[1], white);
  assert.deepEqual(configuredPaintMixAnchors([inactive, dealer, unrelated]), []);
});
