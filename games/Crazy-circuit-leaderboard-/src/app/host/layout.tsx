// Host screens always read the live competition state for the signed-in host.
export const dynamic = "force-dynamic";

export default function HostLayout({ children }: { children: React.ReactNode }) {
  return children;
}
