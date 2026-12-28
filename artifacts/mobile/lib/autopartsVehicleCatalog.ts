/**
 * Curated vehicle selector data for Shop by Vehicle / My Garage.
 * Not AI-generated fitment — used only for dependent Make → Model → Year selectors.
 * Engine / trim can also be filled from NHTSA VIN decode (never invents OEM parts).
 */

export type AutopartsVehicleMake = {
  make: string;
  models: string[];
};

export const AUTOPARTS_VEHICLE_MAKES: AutopartsVehicleMake[] = [
  { make: "Toyota", models: ["Corolla", "Camry", "RAV4", "Hilux", "Land Cruiser", "Yaris", "Highlander"] },
  { make: "Honda", models: ["Civic", "Accord", "CR-V", "Fit", "Pilot", "HR-V"] },
  { make: "Nissan", models: ["Sentra", "Altima", "Rogue", "Pathfinder", "Frontier", "Versa"] },
  { make: "Hyundai", models: ["Elantra", "Tucson", "Santa Fe", "Accent", "Sonata", "Kona"] },
  { make: "Kia", models: ["Sportage", "Sorento", "Rio", "Forte", "Telluride", "Soul"] },
  { make: "Ford", models: ["F-150", "Escape", "Explorer", "Focus", "Ranger", "Mustang"] },
  { make: "Chevrolet", models: ["Silverado", "Equinox", "Malibu", "Traverse", "Spark", "Tahoe"] },
  { make: "Jeep", models: ["Wrangler", "Cherokee", "Grand Cherokee", "Compass", "Renegade"] },
  { make: "Volkswagen", models: ["Jetta", "Golf", "Tiguan", "Passat", "Atlas"] },
  { make: "BMW", models: ["3 Series", "5 Series", "X3", "X5", "X1"] },
  { make: "Mercedes-Benz", models: ["C-Class", "E-Class", "GLC", "GLE", "A-Class"] },
  { make: "Mazda", models: ["Mazda3", "CX-5", "CX-30", "Mazda6", "CX-9"] },
  { make: "Subaru", models: ["Outback", "Forester", "Impreza", "Crosstrek", "Legacy"] },
  { make: "Mitsubishi", models: ["Outlander", "Lancer", "Mirage", "Pajero", "ASX"] },
  { make: "Suzuki", models: ["Swift", "Vitara", "Jimny", "SX4", "Grand Vitara"] },
];

export function autopartsYears(from = 1995, to = new Date().getFullYear() + 1): string[] {
  const years: string[] = [];
  for (let y = to; y >= from; y -= 1) years.push(String(y));
  return years;
}

export function modelsForMake(make: string): string[] {
  return AUTOPARTS_VEHICLE_MAKES.find((m) => m.make === make)?.models ?? [];
}
