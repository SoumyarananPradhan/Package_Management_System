import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { api, ApiError } from "../api/client";
import { useAuth } from "../auth/useAuth";
import { ErrorState, LoadingState } from "../components/States";

const labels: Record<string, string> = { PICKED_UP: "Mark picked up", IN_TRANSIT: "Hub scan: mark in transit", OUT_FOR_DELIVERY: "Start delivery", DELIVERED: "Confirm delivery", DELIVERY_FAILED: "Mark delivery failed", RTO_IN_TRANSIT: "Start return to origin", RETURNED: "Mark returned", CANCELLED: "Cancel shipment" };
export default function ShipmentDetailPage() {
  const id = Number(useParams().id);
  const { user } = useAuth();
  const qc = useQueryClient();
  const detail = useQuery({ queryKey: ["shipment", id], queryFn: () => api.shipment(id), enabled: Number.isFinite(id) });
  const [otp, setOtp] = useState("");
  const [reason, setReason] = useState("");
  const [hub, setHub] = useState("");
  const [share, setShare] = useState(false);
  const [locationError, setLocationError] = useState("");
  const [actionError, setActionError] = useState("");
  const [sampleBusy, setSampleBusy] = useState(false);
  const keys = useRef(new Map<string, string>());
  const shipment = detail.data;
  const isActiveDelivery = shipment?.status === "OUT_FOR_DELIVERY" && shipment.active_assignments.some((a) => a.kind === "DELIVERY" && a.status === "ACTIVE" && a.agent === user?.id);
  useEffect(() => {
    if (!share || !isActiveDelivery) return;
    if (!navigator.geolocation) return;
    let stopped = false;
    const send = () => navigator.geolocation.getCurrentPosition((position) => {
      if (stopped) return;
      void api.sendLocation({ lat: String(position.coords.latitude), lng: String(position.coords.longitude) }).catch((e: unknown) => setLocationError(e instanceof Error ? e.message : "Could not send location."));
    }, (error) => { if (!stopped) { setLocationError(error.code === error.PERMISSION_DENIED ? "Location permission was denied. Enable it in browser settings to share." : error.message); setShare(false); } }, { enableHighAccuracy: true, maximumAge: 0 });
    send(); const timer = window.setInterval(send, 15_000);
    return () => { stopped = true; window.clearInterval(timer); };
  }, [share, isActiveDelivery]);
  const transition = useMutation({ mutationFn: ({ to, key }: { to: string; key: string; intent: string }) => api.transition(id, { to_status: to, ...(to === "DELIVERED" ? { otp } : {}), ...(to === "DELIVERY_FAILED" ? { reason } : {}), ...(to === "IN_TRANSIT" && hub ? { hub_id: Number(hub) } : {}) }, key), onSuccess: async (_, vars) => { keys.current.delete(vars.intent); setActionError(""); setOtp(""); setReason(""); setLocationError(""); if (vars.to === "DELIVERED" || vars.to === "DELIVERY_FAILED") setShare(false); await Promise.all([qc.invalidateQueries({ queryKey: ["shipment", id] }), qc.invalidateQueries({ queryKey: ["agent-tasks"] }), qc.invalidateQueries({ queryKey: ["ops-shipments"] }), qc.invalidateQueries({ queryKey: ["ops-summary"] })]); }, onError: async (e: unknown) => { setActionError(e instanceof ApiError && e.status === 409 ? "This shipment changed before the action was saved. Latest status and available actions have been refreshed." : e instanceof Error ? e.message : "Action failed."); if (e instanceof ApiError && e.status === 409) await detail.refetch(); } });
  const act = (to: string) => { const intent = JSON.stringify([to, to === "DELIVERED" ? otp : "", to === "DELIVERY_FAILED" ? reason : "", to === "IN_TRANSIT" ? hub : ""]); let key = keys.current.get(intent); if (!key) { key = crypto.randomUUID(); keys.current.set(intent, key); } transition.mutate({ to, key, intent }); };
  const sendSample = async () => { setSampleBusy(true); setLocationError(""); try { await api.sendLocation({ lat: "12.9716", lng: "77.5946" }); } catch (e) { setLocationError(e instanceof Error ? e.message : "Could not send sample location."); } finally { setSampleBusy(false); } };
  if (!Number.isFinite(id)) return <ErrorState title="Invalid shipment" />;
  if (detail.isPending) return <LoadingState label="Loading shipment…" />;
  if (detail.isError || !shipment) return <ErrorState title="Could not load shipment" message={detail.error?.message} retry={() => void detail.refetch()} />;
  return <div className="mx-auto max-w-3xl space-y-5"><header><p className="text-sm text-slate-500">{shipment.tracking_number}</p><h1 className="text-2xl font-semibold">{shipment.status.replaceAll("_", " ")}</h1></header><section className="rounded-lg border bg-white p-4"><dl className="grid grid-cols-2 gap-4 text-sm"><div><dt className="text-slate-500">Weight</dt><dd>{shipment.weight_grams} g</dd></div><div><dt className="text-slate-500">Price</dt><dd>₹{(shipment.price_paise / 100).toFixed(2)}</dd></div><div><dt className="text-slate-500">Recipient</dt><dd>{shipment.recipient_name}</dd></div><div><dt className="text-slate-500">Attempts</dt><dd>{shipment.delivery_attempts}</dd></div></dl></section>
    {shipment.allowed_transitions.length > 0 && <section className="space-y-3 rounded-lg border bg-white p-4"><h2 className="font-semibold">Available actions</h2>{shipment.allowed_transitions.includes("DELIVERED") && <label className="block text-sm">Delivery OTP<input inputMode="numeric" maxLength={6} value={otp} onChange={(e)=>setOtp(e.target.value.replace(/\D/g,""))} className="mt-1 block w-full rounded border p-3" placeholder="6-digit OTP" /></label>}{shipment.allowed_transitions.includes("DELIVERY_FAILED") && <label className="block text-sm">Failure reason<input value={reason} onChange={(e)=>setReason(e.target.value)} className="mt-1 block w-full rounded border p-3" placeholder="Reason delivery failed" /></label>}{shipment.allowed_transitions.includes("IN_TRANSIT") && <label className="block text-sm">Hub ID<input type="number" value={hub} onChange={(e)=>setHub(e.target.value)} className="mt-1 block w-full rounded border p-3" placeholder="Hub completing the scan" /></label>}{actionError && <p role="alert" className="text-sm text-red-700">{actionError}</p>}<div className="grid gap-2 sm:grid-cols-2">{shipment.allowed_transitions.map((to)=><button key={to} disabled={transition.isPending || (to === "DELIVERED" && otp.length !== 6) || (to === "DELIVERY_FAILED" && !reason.trim()) || (to === "IN_TRANSIT" && !hub)} className="rounded bg-slate-900 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50" onClick={()=>act(to)}>{transition.isPending && transition.variables?.to === to ? "Saving…" : labels[to] ?? to.replaceAll("_", " ")}</button>)}</div></section>}
    {user?.role === "CUSTOMER" && shipment.status === "OUT_FOR_DELIVERY" && <div className="rounded border border-amber-200 bg-amber-50 p-4"><h2 className="font-semibold">Delivery OTP</h2><p className="text-sm">Use the OTP shown in your account when handing the parcel to the recipient.</p></div>}
    {user?.role === "AGENT" && <section className="rounded-lg border bg-white p-4"><h2 className="font-semibold">Share location</h2><p className="mt-1 text-sm text-slate-600">Your location is sent every 15 seconds while this delivery is active.</p><label className="mt-3 flex items-center gap-3"><input type="checkbox" checked={share && Boolean(isActiveDelivery)} disabled={!isActiveDelivery} onChange={(e)=>{ if (e.target.checked && !navigator.geolocation) { setLocationError("This browser does not support location sharing."); return; } setLocationError(""); setShare(e.target.checked); }} /> Share location</label>{!isActiveDelivery && <p className="mt-2 text-sm text-slate-500">Location sharing is available during an active delivery only.</p>}{locationError && <p role="alert" className="mt-2 text-sm text-red-700">{locationError}</p>}{import.meta.env.VITE_DEMO_MODE === "true" && <button disabled={!isActiveDelivery || sampleBusy} onClick={()=>void sendSample()} className="mt-3 rounded border px-3 py-2 text-sm disabled:opacity-50">{sampleBusy?"Sending…":"Send sample location"}</button>}</section>}
    <section className="rounded-lg border bg-white p-4"><h2 className="font-semibold">Timeline</h2><ol className="mt-3 space-y-3">{shipment.timeline.map((item,i)=><li key={`${item.time}-${i}`} className="border-l-2 border-slate-300 pl-3"><p className="text-sm font-medium">{item.status}</p>{item.public_note && <p className="text-xs text-slate-600">{item.public_note}</p>}<time className="text-xs text-slate-500">{new Date(item.time).toLocaleString()}</time></li>)}</ol></section></div>;
}
