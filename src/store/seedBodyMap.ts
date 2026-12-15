// Demo body-map points on the plain body diagram (public/bodymap). Positions and names were produced by the
// module's own suggestion engine (assets/js/suggest.js) so they match what a nurse would get by clicking there.
import type { BodyMapPoint } from './types';

const SITES = {
  rknee: { x: 163, y: 385, nx: 0.43342, ny: 0.70662, anatomicalName: "Patellar Region (Right)", region: "Patellar Region (Right)", regionTerm: "patellar_reg", side: 'R', suggestions: [{"name":"Patellar Region (Right)","confidence":"probable"}] },
  lknee: { x: 213, y: 385, nx: 0.56637, ny: 0.70662, anatomicalName: "Patellar Region (Left)", region: "Patellar Region (Left)", regionTerm: "patellar_reg", side: 'L', suggestions: [{"name":"Patellar Region (Left)","confidence":"probable"}] },
  rwrist: { x: 109, y: 284, nx: 0.28984, ny: 0.52125, anatomicalName: "Palmar Region (Right)", region: "Palmar Region (Right)", regionTerm: "palmar_reg", side: 'R', suggestions: [{"name":"Palmar Region (Right)","confidence":"possible"},{"name":"Digital Region (Fingers) (Right)","confidence":"possible"}] },
  lwrist: { x: 267, y: 284, nx: 0.70996, ny: 0.52125, anatomicalName: "Palmar Region (Left)", region: "Palmar Region (Left)", regionTerm: "palmar_reg", side: 'L', suggestions: [{"name":"Palmar Region (Left)","confidence":"possible"},{"name":"Digital Region (Fingers) (Left)","confidence":"possible"}] },
  rshoulder: { x: 138, y: 131, nx: 0.36695, ny: 0.24043, anatomicalName: "Deltoid Region (Right)", region: "Deltoid Region (Right)", regionTerm: "deltoid_reg", side: 'R', suggestions: [{"name":"Deltoid Region (Right)","confidence":"probable"},{"name":"Acromial Region (Right)","confidence":"possible"}] },
  lshoulder: { x: 238, y: 131, nx: 0.63285, ny: 0.24043, anatomicalName: "Deltoid Region (Left)", region: "Deltoid Region (Left)", regionTerm: "deltoid_reg", side: 'L', suggestions: [{"name":"Deltoid Region (Left)","confidence":"probable"},{"name":"Acromial Region (Left)","confidence":"possible"}] },
  rankle: { x: 162, y: 470, nx: 0.43076, ny: 0.86262, anatomicalName: "Tarsal Region (Right)", region: "Tarsal Region (Right)", regionTerm: "tarsal_reg", side: 'R', suggestions: [{"name":"Tarsal Region (Right)","confidence":"probable"},{"name":"Dorsum of Foot (Right)","confidence":"possible"},{"name":"Pedal Region (Right)","confidence":"possible"}] },
  lhand: { x: 272, y: 305, nx: 0.72326, ny: 0.55979, anatomicalName: "Digital Region (Fingers) (Left)", region: "Digital Region (Fingers) (Left)", regionTerm: "digital_hand", side: 'L', suggestions: [{"name":"Digital Region (Fingers) (Left)","confidence":"probable"}] },
  chest: { x: 175, y: 170, nx: 0.46533, ny: 0.31201, anatomicalName: "Pectoral Region (Right)", region: "Pectoral Region (Right)", regionTerm: "pectoral_reg", side: 'R', suggestions: [{"name":"Pectoral Region (Right)","confidence":"probable"},{"name":"Thoracic Region","confidence":"possible"},{"name":"Cardiac Region (Precordium)","confidence":"possible"}] },
  lelbow: { x: 249, y: 197, nx: 0.66210, ny: 0.36157, anatomicalName: "Cubital Region (Left)", region: "Cubital Region (Left)", regionTerm: "cubital_reg", side: 'L', suggestions: [{"name":"Cubital Region (Left)","confidence":"probable"},{"name":"Antecubital Fossa (Left)","confidence":"possible"}] },
} as const;
export type SeedSite = keyof typeof SITES;

/** Maps a JOINTS label (e.g. 'R knee') to a demo site. */
export const JOINT_SITE: Record<string, SeedSite> = {
  'R knee': 'rknee', 'L knee': 'lknee', 'R wrist': 'rwrist', 'L wrist': 'lwrist', 'R shoulder': 'rshoulder', 'L shoulder': 'lshoulder',
  'R ankle': 'rankle', 'L elbow': 'lelbow', 'L MCP2': 'lhand', 'L MCP3': 'lhand', 'L PIP2': 'lhand', 'L PIP3': 'lhand',
};

export function seedBodyMap(sites: { site: SeedSite; category: BodyMapPoint['category']; notes?: string; confirmed?: boolean }[], at: string): BodyMapPoint[] {
  return sites.map((x, i) => {
    const s = SITES[x.site];
    return {
      id: `bm_${x.site}_${i}_${at.slice(0, 10)}`, mode: 'plain', number: i + 1, x: s.x, y: s.y, nx: s.nx, ny: s.ny,
      anatomicalName: s.anatomicalName, confirmed: x.confirmed ?? true, suggestions: s.suggestions.map((q) => ({ ...q })), region: s.region, regionTerm: s.regionTerm,
      side: s.side as BodyMapPoint['side'], category: x.category, customLabel: '', notes: x.notes ?? '', createdAt: at, updatedAt: at,
    };
  });
}
