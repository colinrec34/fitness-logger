// Leaflet needs real layout, which jsdom doesn't have; page tests replace the
// map components with inert stand-ins.
import type { ReactNode } from "react";

const Box = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
const Nothing = () => null;

export const leafletMock = {
  MapContainer: ({ children }: { children?: ReactNode }) => <div data-testid="map">{children}</div>,
  TileLayer: Nothing,
  Marker: Box,
  Popup: Box,
  Tooltip: Box,
  Polyline: Box,
  useMap: () => ({ setView() {}, fitBounds() {} }),
};
