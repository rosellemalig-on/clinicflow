// Staff box: tick which services each doctor handles, then save

import { useEffect, useState } from "react";
import { useClinicFlowStore } from "@/data/clinicFlowStore";
import { getDoctorServices, saveDoctorServices } from "@/api/doctorServiceApi";

export default function DoctorServicesBox() {
  const { state } = useClinicFlowStore();
  const [links, setLinks] = useState([]);
  const [savingDoctorId, setSavingDoctorId] = useState(null);
  const [feedbackByDoctor, setFeedbackByDoctor] = useState({});

  useEffect(() => {
    let active = true;
    getDoctorServices()
      .then((data) => {
        if (active) setLinks(Array.isArray(data) ? data : []);
      })
      .catch(() => {
        if (active) setLinks([]);
      });
    return () => {
      active = false;
    };
  }, []);

  const isChecked = (doctorId, serviceId) =>
    links.some((l) => l.doctorId === doctorId && l.serviceId === serviceId);

  const handleToggle = (doctorId, serviceId) => {
    setLinks((prev) => {
      const exists = prev.some((l) => l.doctorId === doctorId && l.serviceId === serviceId);
      if (exists) {
        return prev.filter((l) => !(l.doctorId === doctorId && l.serviceId === serviceId));
      }
      return [...prev, { doctorId, serviceId }];
    });
    setFeedbackByDoctor((prev) => ({ ...prev, [doctorId]: null }));
  };

  const handleSave = async (doctorId) => {
    const serviceIds = links.filter((l) => l.doctorId === doctorId).map((l) => l.serviceId);
    setSavingDoctorId(doctorId);
    try {
      await saveDoctorServices(doctorId, serviceIds);
      setFeedbackByDoctor((prev) => ({
        ...prev,
        [doctorId]: { type: "success", text: "Saved!" },
      }));
    } catch (err) {
      setFeedbackByDoctor((prev) => ({
        ...prev,
        [doctorId]: { type: "error", text: err.message || "Failed to save." },
      }));
    } finally {
      setSavingDoctorId(null);
    }
  };

  return (
    <section className="mt-6 rounded-2xl border border-teal-200/70 bg-white p-5 shadow-2xs sm:p-6">
      <h2 className="text-sm font-bold text-[#062b26]">Doctor Services</h2>
      <p className="mb-4 text-xs text-slate-500">
        Tick the services each doctor handles. Patients will only see these doctors when booking.
      </p>

      {state.doctors.map((doc) => {
        const feedback = feedbackByDoctor[doc.doctorId];
        return (
          <div key={doc.doctorId} className="mb-3 rounded-xl border border-teal-100 p-3">
            <p className="text-sm font-semibold text-[#062b26]">{doc.name}</p>

            <div className="mt-2 flex flex-wrap gap-3">
              {state.services.map((svc) => (
                <label key={svc.serviceId} className="flex items-center gap-1.5 text-xs">
                  <input
                    type="checkbox"
                    checked={isChecked(doc.doctorId, svc.serviceId)}
                    onChange={() => handleToggle(doc.doctorId, svc.serviceId)}
                  />
                  {svc.name}
                </label>
              ))}
            </div>

            <div className="mt-3 flex items-center gap-3">
              <button
                type="button"
                disabled={savingDoctorId === doc.doctorId}
                onClick={() => handleSave(doc.doctorId)}
                className="rounded-lg bg-teal-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
              >
                {savingDoctorId === doc.doctorId ? "Saving…" : "Save services"}
              </button>
              {feedback && (
                <span
                  className={`text-xs font-medium ${
                    feedback.type === "error" ? "text-rose-600" : "text-teal-700"
                  }`}
                >
                  {feedback.text}
                </span>
              )}
            </div>
          </div>
        );
      })}
    </section>
  );
}
