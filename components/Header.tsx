"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

export default function Header({ mode }: { mode?: string }) {
  const path = usePathname();
  const [detectedMode, setDetectedMode] = useState(mode || "unknown");
  const [demoEnabled, setDemoEnabled] = useState(false);
  useEffect(() => {
    if (mode) { setDetectedMode(mode); }
    fetch("/api/status").then(response => response.json()).then(data => {
      if (!mode) setDetectedMode(data.ai?.mode || "unconfigured");
      setDemoEnabled(Boolean(data.demo?.enabled));
    }).catch(() => {
      if (!mode) setDetectedMode("unconfigured");
    });
  }, [mode]);
  return <>
    {demoEnabled && <div className="demo-banner" role="status">公开演示模式：模型 Key 仅保存在服务端；对话有频率与日额度限制；管理配置默认只读。推荐走 <a href="/demo">/demo</a> 体验。</div>}
    <header className="topbar">
      <div className="brand"><div className="brand-mark">S</div><span>SnackOps</span></div>
      <nav className="nav"><Link className={path === "/" ? "active" : ""} href="/">Agent</Link><Link className={path.startsWith("/demo") ? "active" : ""} href="/demo">Demo</Link><Link className={path.startsWith("/planner") ? "active" : ""} href="/planner">Planner</Link><Link className={path.startsWith("/skills") ? "active" : ""} href="/skills">Skill</Link><Link className={path.startsWith("/tools") ? "active" : ""} href="/tools">Tool</Link><Link className={path.startsWith("/ops") ? "active" : ""} href="/ops">运营</Link><Link className={path.startsWith("/catalog") ? "active" : ""} href="/catalog">数据</Link></nav>
      <div className="status"><i className={`dot ${detectedMode === "ai" ? "" : "off"}`}/> {detectedMode === "ai" ? "真实模型模式" : detectedMode === "unconfigured" ? "模型未配置" : "正在检查模型"}{demoEnabled ? " · Demo" : ""}</div>
    </header>
  </>;
}
