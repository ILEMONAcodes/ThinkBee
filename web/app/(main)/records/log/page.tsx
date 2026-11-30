import { Suspense } from "react";
import { RecordEditor } from "@/components/records/record-editor";
import "../records.css";

export default function LogPage() { return <Suspense><RecordEditor /></Suspense>; }
