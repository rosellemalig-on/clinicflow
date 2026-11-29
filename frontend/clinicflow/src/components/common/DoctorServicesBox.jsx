// Staff box: tick which services each doctor handles, then save

import { useEffect, useState } from "react";
import { useClinicFlowStore } from "@/data/clinicFlowStore";
import { getDoctorServices, saveDoctorServices } from "@/api/doctorServiceApi";

export default function DoctorServicesBox() {
  const { state } = useClinicFlowStore();
  const [links, setLinks] = useState([]);
  const [message, setMessage] = useState("");

  // load the saved links from the database
  useEffect(() => {
    getDoctorServices()
      .then(setLinks)
      .catch(() => setLinks([]));
  }, []);

  const isChecked = (doctorId, serviceId) =>
    links.some((l) => l.doctorId === doctorId && l.serviceId === serviceId);

  const handleToggle = (doctorId, serviceId) => {
    if (isChecked(doctorId, serviceId)) {
      setLinks(links.filter((l) => !(l.doctorId === doctorId && l.serviceId === serviceId)));
    } else {
      setLinks([...links, { doctorId, serviceId }]);
    }
    setMessage("");
  };

  const handleSave = async (doctorId) => {
    const serviceIds = links.filter((l) => l.doctorId === doctorId).map((l) => l.serviceId);
    try {
      await saveDoctorServices(doctorId, serviceIds);
      setMessage("Saved!");
    } catch (err) {
      setMessage(err.message || "Failed to save.");
    }
  };

  return (
    <section className="mt-6 rounded-2xl border border-teal-200/70 bg-white p-5 shadow-2xs sm:p-6">
      <h2 className="text-sm font-bold text-[#062b26]">Doctor Services</h2>
      <p className="mb-4 text-xs text-slate-500">
        Tick the services each doctor handles. Patients will only see these doctors when booking.
      </p>

      {state.doctors.map((doc) => (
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

          <button
            type="button"
            onClick={() => handleSave(doc.doctorId)}
            className="mt-3 rounded-lg bg-teal-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
          >
            Save services
          </button>
        </div>
      ))}

      {message && <p className="mt-2 text-xs font-medium text-teal-800">{message}</p>}
    </section>
  );
}