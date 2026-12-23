import type { CategoryId, VehicleKind } from './economy';
import type { ItemId } from './items';

/**
 * Themed loads (GDD § 4.2): some clients come from somewhere, and it shows. A theme changes WHICH things are in the
 * load, never how much metal: systems/lots.ts keeps the mass of each material, so a theme is worth the same per kg.
 */
export type ThemeId =
  | 'kitchen' | 'atticSale' | 'plumbing' | 'siteEnd' | 'cellar' | 'garage' | 'garden'
  | 'bikeShop' | 'bathroom' | 'student' | 'bistro' | 'electrician' | 'workshop' | 'roadworks';

export interface LoadTheme {
  id: ThemeId;
  /** Loads it can be: only the ones whose table holds its items matter. */
  categories: CategoryId[];
  /** Who brings it. */
  vehicles: VehicleKind[];
  /** Draw weight among the themes that fit. */
  weight: number;
  /** What it is made of (those the category's table holds). */
  items: ItemId[];
}

export const THEMING = {
  /** Share of the loads with a theme, when at least one fits the vehicle and the category. */
  chance: 0.55,
  /** Draw weight of the theme's items, and of all the others. */
  focus: 5,
  rest: 0.3,
  /** Largest share of a category's metal that can come inside composites. */
  mostInComposites: 0.8,
};

/** Open vehicles: how many things of the load are seen on them, and what share of it is known on arrival. */
export const ON_SHOW: Partial<Record<VehicleKind, { items: number; share: number }>> = {
  car: { items: 1, share: 0.6 },
  carTrailer: { items: 9, share: 0.7 },
  pickup: { items: 8, share: 0.7 },
  flatbed: { items: 14, share: 0.6 },
  cargoTrike: { items: 4, share: 0.8 },
};

export const THEMES: Record<ThemeId, LoadTheme> = {
  kitchen: {
    id: 'kitchen', categories: ['encombrants', 'ferraille'], vehicles: ['carTrailer', 'pickup', 'van', 'flatbed', 'hookTruck'], weight: 3,
    items: ['miniFridge', 'microwave', 'cookingPot', 'washingMachine', 'coffeePot', 'tapSet', 'copperCauldron', 'woodenChair', 'crumpledSheet', 'cardboardBox', 'plank', 'tinCan'],
  },
  atticSale: {
    id: 'atticSale', categories: ['toutVenant', 'encombrants'], vehicles: ['car', 'carTrailer', 'pickup', 'van', 'cargoTrike'], weight: 3,
    items: ['guitar', 'suitcase', 'teddyBear', 'gardenGnome', 'skateboard', 'crtTv', 'bicycle', 'copperCauldron', 'coffeePot', 'cookingPot', 'deskFan', 'cardboardBox', 'woodenChair'],
  },
  plumbing: {
    id: 'plumbing', categories: ['ferraille', 'cables', 'demolition'], vehicles: ['car', 'van', 'pickup', 'cargoTrike'], weight: 3,
    items: ['copperPipe', 'tapSet', 'heatCoil', 'hotWaterTank', 'radiator', 'toilet', 'pvcPipe', 'gasBottle', 'ventDuct', 'toolbox', 'bucket'],
  },
  siteEnd: {
    id: 'siteEnd', categories: ['demolition', 'ferraille'], vehicles: ['dumpTruck', 'flatbed', 'van', 'pickup', 'hookTruck'], weight: 3,
    items: ['rubbleBag', 'wheelbarrow', 'scaffoldTube', 'fencePanel', 'glazedWindow', 'windowProfile', 'ladder', 'copperPipe', 'plank', 'pallet', 'bucket', 'beam'],
  },
  cellar: {
    id: 'cellar', categories: ['toutVenant', 'encombrants'], vehicles: ['car', 'carTrailer', 'pickup', 'hookTruck'], weight: 3,
    items: ['suitcase', 'cardboardBox', 'crtTv', 'tinCan', 'trashBag', 'gasBottle', 'woodenChair', 'carpetRoll', 'canBag', 'drum', 'copperCauldron', 'wireCoil', 'deskFan'],
  },
  garage: {
    id: 'garage', categories: ['ferraille', 'encombrants'], vehicles: ['car', 'carTrailer', 'pickup', 'flatbed', 'van'], weight: 3,
    items: ['tire', 'rim', 'toolbox', 'drum', 'gasBottle', 'crumpledSheet', 'electricMotor', 'copperPipe', 'bucket', 'washingMachine'],
  },
  garden: {
    id: 'garden', categories: ['toutVenant', 'encombrants'], vehicles: ['car', 'carTrailer', 'pickup', 'flatbed', 'hookTruck', 'cargoTrike'], weight: 3,
    items: ['wheelbarrow', 'gardenGnome', 'parasol', 'gardenChair', 'barbecue', 'plasticChair', 'fencePanel', 'ladder', 'plank', 'bucket', 'trashBag', 'pvcPipe', 'bicycle'],
  },
  bikeShop: {
    id: 'bikeShop', categories: ['encombrants', 'ferraille'], vehicles: ['car', 'cargoTrike', 'van'], weight: 2,
    items: ['bicycle', 'bikeWheel', 'bikeFrame', 'skateboard', 'toolbox', 'tire', 'cardboardBox', 'copperPipe'],
  },
  bathroom: {
    id: 'bathroom', categories: ['encombrants', 'ferraille', 'demolition'], vehicles: ['carTrailer', 'van', 'flatbed', 'pickup'], weight: 2,
    items: ['bathtub', 'toilet', 'tapSet', 'washingMachine', 'glazedWindow', 'windowProfile', 'hotWaterTank', 'copperPipe', 'radiator', 'pvcPipe', 'carpetRoll', 'ventDuct'],
  },
  student: {
    id: 'student', categories: ['toutVenant', 'encombrants'], vehicles: ['car', 'cargoTrike', 'van', 'carTrailer'], weight: 2,
    items: ['guitar', 'mattress', 'microwave', 'skateboard', 'officeChair', 'canBag', 'coffeePot', 'cookingPot', 'suitcase', 'plasticChair', 'cardboardBox', 'tinCan'],
  },
  bistro: {
    id: 'bistro', categories: ['encombrants', 'ferraille'], vehicles: ['van', 'pickup', 'flatbed', 'car'], weight: 2,
    items: ['keg', 'miniFridge', 'parasol', 'woodenChair', 'coffeePot', 'copperCauldron', 'tapSet', 'gasBottle', 'canBag', 'cookingPot', 'shoppingTrolley', 'bucket'],
  },
  electrician: {
    id: 'electrician', categories: ['cables'], vehicles: ['van'], weight: 4,
    items: ['cableReel', 'wireCoil', 'electricMotor', 'satelliteDish', 'crtTv', 'deskFan', 'microwave', 'ladder', 'cardboardBox', 'pvcPipe', 'toolbox', 'crumpledSheet'],
  },
  workshop: {
    id: 'workshop', categories: ['ferraille', 'cables'], vehicles: ['van', 'flatbed', 'dumpTruck', 'carTrailer'], weight: 2,
    items: ['electricMotor', 'toolbox', 'drum', 'gasBottle', 'crumpledSheet', 'cableReel', 'windowProfile', 'ventDuct', 'pallet', 'plank', 'officeChair', 'deskFan'],
  },
  roadworks: {
    id: 'roadworks', categories: ['demolition', 'ferraille'], vehicles: ['dumpTruck', 'flatbed', 'pickup'], weight: 2,
    items: ['roadSign', 'fencePanel', 'wheelbarrow', 'rubbleBag', 'beam', 'pvcPipe', 'scaffoldTube', 'drum', 'copperPipe', 'pallet'],
  },
};
export const THEME_IDS = Object.keys(THEMES) as ThemeId[];
