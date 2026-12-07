import { useState, useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import gsap from 'gsap';
import './LightPages.css';
import './Dashboard.css';
import { SCHOOLS, MAJORS } from '../utils/data';
import {
  TRACK_OPTIONS, TEAM_NAME_MAX_LENGTH, TEAM_CODE_PATTERN, RESUME_ACCEPT, resumeFileError,
} from '../utils/registrationOptions';

import { BACKEND_URL } from "../config";

const DIETARY_VALUE_MAP: Record<string, string> = {
  none: "None / No restrictions",
  vegetarian: "Vegetarian",
  vegan: "Vegan",
  halal: "Halal",
  kosher: "Kosher",
  glutenFree: "Gluten-Free",
  "gluten-free": "Gluten-Free",
  nutAllergy: "Nut Allergy",
  "nut allergy": "Nut Allergy",
  other: "Other",
};

const DIETARY_OPTIONS = [
  "None / No restrictions",
  "Vegetarian",
  "Vegan",
  "Halal",
  "Kosher",
  "Gluten-Free",
  "Nut Allergy",
  "Other",
];

export default function Dashboard() {
  const [session, setSession] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [registration, setRegistration] = useState<any>(null);
  const [teamInfo, setTeamInfo] = useState<any>(null);

  // Form states
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [phone, setPhone] = useState("");
  const [age, setAge] = useState("");
  const [school, setSchool] = useState("");
  const [major, setMajor] = useState("");
  const [year, setYear] = useState("Freshman");
  const [level, setLevel] = useState("Undergraduate");
  const [teamStatus, setTeamStatus] = useState("Solo");
  const [teamName, setTeamName] = useState("");
  const [teamCode, setTeamCode] = useState("");
  const [track, setTrack] = useState("");
  const [tshirt, setTshirt] = useState("M");
  const [dietary, setDietary] = useState<string[]>([]);
  const [dietaryOtherText, setDietaryOtherText] = useState("");
  const [gender, setGender] = useState("");
  const [hearAbout, setHearAbout] = useState("");
  const [notes, setNotes] = useState("");

  const [schoolMatches, setSchoolMatches] = useState<any[]>([]);
  const [showSchoolMatches, setShowSchoolMatches] = useState(false);
  const [majorMatches, setMajorMatches] = useState<any[]>([]);
  const [showMajorMatches, setShowMajorMatches] = useState(false);
  const schoolWrapRef = useRef<HTMLDivElement>(null);
  const majorWrapRef = useRef<HTMLDivElement>(null);

  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(false);
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [showDeleteTeamModal, setShowDeleteTeamModal] = useState(false);
  const [showTeamStatusWarning, setShowTeamStatusWarning] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [deletingTeam, setDeletingTeam] = useState(false);
  const [pendingTeamStatus, setPendingTeamStatus] = useState("");
  const [showLeaveTeamModal, setShowLeaveTeamModal] = useState(false);
  const [leavingTeam, setLeavingTeam] = useState(false);
  const [codeCopied, setCodeCopied] = useState(false);
  const [resumeBusy, setResumeBusy] = useState(false);
  const resumeInputRef = useRef<HTMLInputElement>(null);

  // Save differences
  const [changes, setChanges] = useState<any[]>([]);
  const [showDiff, setShowDiff] = useState(false);
  
  const [snapshot, setSnapshot] = useState<any>({});

  // Toast
  const [toastMsg, setToastMsg] = useState("");
  const [toastType, setToastType] = useState("");
  const toastRef = useRef<HTMLDivElement>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const navigate = useNavigate();

  useEffect(() => {
    let s;
    try {
      const raw = localStorage.getItem("kuh_session");
        if (raw) {
          s = JSON.parse(raw);
          if (s.expiresAt > Date.now()) {
            setSession(s);
          } else {
            localStorage.removeItem("kuh_session");
          }
      }
    } catch(e) {}

    if (!s || s.expiresAt <= Date.now()) {
      navigate('/?login=1');
      return;
    }

    if (s.token) {
      fetch(`${BACKEND_URL}/me`, {
        headers: { Authorization: `Bearer ${s.token}` },
      }).then(r => r.json()).then(data => {
        if (!data.success) {
          if (data.error?.toLowerCase().includes("token")) {
            localStorage.removeItem("kuh_session");
            navigate('/?login=1');
          } else {
            populateForm(s);
          }
          return;
        }
        const newSession = { ...mapServerUser(data.user, data.registration, s), team: data.team || null };
        setRegistration(data.registration || null);
        setTeamInfo(data.team || null);
        setSession(newSession);
        localStorage.setItem("kuh_session", JSON.stringify(newSession));
        populateForm(newSession);
      }).catch(() => {});
    } else {
      populateForm(s);
    }

    setLoading(false);

    // Initial animations
    if (!window.matchMedia || !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      gsap.fromTo("#dash-hero", { opacity: 0 }, { opacity: 1, duration: 0.6, ease: "power2.out", delay: 0.1 });
      gsap.fromTo("#dash-body .dash-card",
        { opacity: 0, y: 20 },
        { opacity: 1, y: 0, duration: 0.5, stagger: 0.1, ease: "power2.out", delay: 0.25 }
      );
    }
  }, [navigate]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (schoolWrapRef.current && !schoolWrapRef.current.contains(e.target as Node)) {
        setShowSchoolMatches(false);
      }
      if (majorWrapRef.current && !majorWrapRef.current.contains(e.target as Node)) {
        setShowMajorMatches(false);
      }
    };

    document.addEventListener('click', handleClickOutside);
    return () => document.removeEventListener('click', handleClickOutside);
  }, []);

  const getMatchList = (val: string, items: any[]) => {
    if (!val || val.length < 2) return [];
    const q = val.toLowerCase().trim();
    return items.filter(item => {
      if (item.n.toLowerCase().includes(q)) return true;
      return item.a.some((alias: string) => alias.toLowerCase().includes(q));
    }).slice(0, 5);
  };

  const handleSchoolChange = (value: string) => {
    setSchool(value);
    const matches = getMatchList(value, SCHOOLS);
    setSchoolMatches(matches);
    setShowSchoolMatches(matches.length > 0);
  };

  const handleMajorChange = (value: string) => {
    setMajor(value);
    const matches = getMatchList(value, MAJORS);
    setMajorMatches(matches);
    setShowMajorMatches(matches.length > 0);
  };

  const mapServerUser = (user: any, reg: any, existingSession: any) => ({
    ...existingSession,
    userId: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    registrationId: reg?.id || existingSession.registrationId,
    phone: reg?.phone || "",
    age: reg?.age || "",
    gender: reg?.gender || "",
    school: reg?.college_university || "",
    major: reg?.major || "",
    year: reg?.year_of_study || "",
    level: reg?.level_of_study || "",
    teamStatus: reg?.team_status || "",
    track: reg?.intended_track || "",
    tshirt: reg?.tshirt_size || "M",
    dietary: reg?.dietary_restrictions || "",
    hearAbout: reg?.referral_source || "",
    notes: reg?.additional_info || "",
    status: reg ? "Registered" : (existingSession.status === "Cancelled" ? "Cancelled" : "No Registration"),
  });

  const normalizeDietaryValue = (value: string) => {
    const trimmed = value.trim();
    return DIETARY_VALUE_MAP[trimmed] || DIETARY_VALUE_MAP[trimmed.toLowerCase()] || trimmed;
  };

  const parseDietary = (rawDietary: string) => {
    const rawParts = (rawDietary || "")
      .split(",")
      .map(part => part.trim())
      .filter(Boolean);

    let otherText = "";
    const values = rawParts.map(part => {
      if (part.toLowerCase().startsWith("other:")) {
        otherText = part.slice(part.indexOf(":") + 1).trim();
        return "Other";
      }
      if (part.toLowerCase().includes("(other:")) {
        const match = part.match(/\(Other:\s*(.*?)\)$/i);
        if (match) otherText = match[1].trim();
        return "Other";
      }
      return normalizeDietaryValue(part);
    });

    const uniqueValues = Array.from(new Set(values));
    return {
      values: uniqueValues.length ? uniqueValues : ["None / No restrictions"],
      otherText,
    };
  };

  const populateForm = (u: any) => {
    setFirstName(u.firstName || "");
    setLastName(u.lastName || "");
    setPhone(u.phone || "");
    setAge(u.age || "");
    setSchool(u.school || "");
    setMajor(u.major || "");
    setYear(u.year || "Freshman");
    setLevel(u.level || "Undergraduate");
    setTeamStatus(u.teamStatus || "Solo");
    setTeamName(u.team?.isCreator ? u.team.teamName : (u.teamName || ""));
    setTeamCode("");
    setTrack(u.track || "");
    setTshirt(u.tshirt || "M");
    setGender(u.gender || "");
    setHearAbout(u.hearAbout || "");
    setNotes(u.notes || "");
    
    const parsedDietary = parseDietary(u.dietary || "");
    setDietary(parsedDietary.values);
    setDietaryOtherText(parsedDietary.otherText);

    setSnapshot({
      firstName: u.firstName || "",
      lastName: u.lastName || "",
      phone: u.phone || "",
      age: u.age || "",
      school: u.school || "",
      major: u.major || "",
      year: u.year || "Freshman",
      level: u.level || "Undergraduate",
      teamStatus: u.teamStatus || "Solo",
      teamName: u.team?.isCreator ? u.team.teamName : (u.teamName || ""),
      teamCode: "",
      track: u.track || "",
      tshirt: u.tshirt || "M",
      dietary: u.dietary || "None / No restrictions",
      gender: u.gender || "",
      hearAbout: u.hearAbout || "",
      notes: u.notes || "",
    });
  };

  const getDietaryString = () => {
    let vals: string[] = [];
    dietary.forEach(d => {
      if (d === "Other") {
        vals.push(dietaryOtherText.trim() ? "Other: " + dietaryOtherText.trim() : "Other");
      } else {
        vals.push(d);
      }
    });
    return vals.length ? vals.join(", ") : "None / No restrictions";
  };

  const showToast = (msg: string, type: string) => {
    setToastMsg(msg);
    setToastType(type);
    if (toastRef.current) {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      gsap.to(toastRef.current, { opacity: 1, x: 0, xPercent: -50, y: 0, duration: 0.3, ease: "power2.out" });
      toastTimerRef.current = setTimeout(() => {
        if (toastRef.current) {
          gsap.to(toastRef.current, { opacity: 0, x: 0, xPercent: -50, y: 20, duration: 0.3, ease: "power2.in" });
        }
      }, 3000);
    }
  };

  const handleDietaryChange = (val: string, checked: boolean) => {
    if (val === "None / No restrictions" && checked) {
      setDietary(["None / No restrictions"]);
    } else {
      let newDiet = dietary.filter(d => d !== "None / No restrictions");
      if (checked) {
        newDiet.push(val);
      } else {
        newDiet = newDiet.filter(d => d !== val);
      }
      setDietary(newDiet);
    }
  };

  const handleTeamStatusChange = (nextStatus: string) => {
    if (teamInfo?.isCreator && teamStatus === 'Create a Team' && nextStatus !== 'Create a Team') {
      setPendingTeamStatus(nextStatus);
      setShowTeamStatusWarning(true);
      return;
    }

    setTeamCode("");
    setTeamStatus(nextStatus);
  };

  const confirmTeamStatusChange = () => {
    setTeamStatus(pendingTeamStatus);
    setTeamCode("");
    setPendingTeamStatus("");
    setShowTeamStatusWarning(false);
  };

  const handleSave = async () => {
    setSaving(true);

    if (!firstName.trim() || !lastName.trim() || !phone.trim() || !age || !school.trim() || !major.trim()) {
      setSaving(false);
      showToast("Name, phone, age, school, and major are required", "error");
      return;
    }
    if (teamStatus === 'Create a Team' && !teamName.trim()) {
      setSaving(false);
      showToast("Team name is required", "error");
      return;
    }
    if (teamStatus === 'Create a Team' && teamName.trim().length > TEAM_NAME_MAX_LENGTH) {
      setSaving(false);
      showToast(`Team name must be ${TEAM_NAME_MAX_LENGTH} characters or fewer`, "error");
      return;
    }
    const trimmedCode = teamCode.trim();
    const alreadyTeammate = Boolean(teamInfo && !teamInfo.isCreator);
    if (teamStatus === 'Join a Team' && !trimmedCode && !alreadyTeammate) {
      setSaving(false);
      showToast("Enter the 6-character team code from your team creator", "error");
      return;
    }
    if (teamStatus === 'Join a Team' && trimmedCode && !TEAM_CODE_PATTERN.test(trimmedCode)) {
      setSaving(false);
      showToast("Team codes are exactly 6 letters/numbers", "error");
      return;
    }
    
    const nowStr = getDietaryString();
    const now = {
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      phone: phone.trim(),
      age,
      school: school.trim(),
      major: major.trim(),
      year,
      level,
      teamStatus, teamName: teamStatus === 'Create a Team' ? teamName.trim() : snapshot.teamName,
      teamCode: trimmedCode, track, tshirt, dietary: nowStr, gender, hearAbout, notes
    };

    const LABELS: Record<string, string> = {
      firstName: "First Name", lastName: "Last Name",
      phone: "Phone", age: "Age", school: "School", major: "Major",
      year: "Year of Study", level: "Level of Study",
      teamStatus: "Team Status", teamName: "Team Name",
      teamCode: "Team Code",
      track: "Track", tshirt: "T-Shirt", dietary: "Dietary",
      gender: "Gender", hearAbout: "Referral Source", notes: "Additional Info",
    };
    
    const diffs: any[] = [];
    Object.keys(LABELS).forEach(k => {
      const snapVal = (snapshot as any)[k] || "—";
      const nowVal = (now as any)[k] || "—";
      if (snapVal !== nowVal) {
        diffs.push({ label: LABELS[k], from: snapVal, to: nowVal });
      }
    });

    setChanges(diffs);
    setShowDiff(true);
    setTimeout(() => setShowDiff(false), 7000);

    const payload = {
      first_name: firstName.trim(),
      last_name: lastName.trim(),
      phone: phone.trim(),
      age,
      gender,
      college_university: school.trim(),
      major: major.trim(),
      year_of_study: year,
      level_of_study: level,
      team_status: teamStatus,
      team_name: teamStatus === 'Create a Team' ? teamName.trim() : undefined,
      team_code: teamStatus === 'Join a Team' && trimmedCode ? trimmedCode : undefined,
      intended_track: track,
      tshirt_size: tshirt,
      dietary_restrictions: nowStr,
      referral_source: hearAbout,
      additional_info: notes,
    };

    fetch(`${BACKEND_URL}/register`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${session.token}`,
      },
      body: JSON.stringify(payload),
    }).then(async response => {
      const data = await response.json();
      if (!data.success) {
        setSaving(false);
        showToast(data.error || "Update failed", "error");
        return;
      }

      if ((teamStatus === 'Create a Team' || teamStatus === 'Join a Team') && !data.team) {
        setSaving(false);
        showToast("Team could not be saved. Please try again.", "error");
        return;
      }

      if (!data.profile || !data.registration) {
        const meResponse = await fetch(`${BACKEND_URL}/me`, {
          headers: { Authorization: `Bearer ${session.token}` },
        });
        const meData = await meResponse.json();

        if (meData.success && meData.user && meData.registration) {
          const refreshedSession = { ...mapServerUser(meData.user, meData.registration, session), team: meData.team || null };
          setRegistration(meData.registration);
          setTeamInfo(meData.team || null);
          setSession(refreshedSession);
          localStorage.setItem("kuh_session", JSON.stringify(refreshedSession));
          populateForm(refreshedSession);
          setSnapshot({
            firstName: refreshedSession.firstName || "",
            lastName: refreshedSession.lastName || "",
            phone: refreshedSession.phone || "",
            age: refreshedSession.age || "",
            school: refreshedSession.school || "",
            major: refreshedSession.major || "",
            year: refreshedSession.year || "Freshman",
            level: refreshedSession.level || "Undergraduate",
            teamStatus: refreshedSession.teamStatus || "Solo",
            teamName: refreshedSession.team?.isCreator ? refreshedSession.team.teamName : "",
            teamCode: "",
            track: refreshedSession.track || "",
            tshirt: refreshedSession.tshirt || "M",
            dietary: refreshedSession.dietary || "None / No restrictions",
            gender: refreshedSession.gender || "",
            hearAbout: refreshedSession.hearAbout || "",
            notes: refreshedSession.notes || "",
          });
          setSaving(false);
          setEditing(false);
          showToast(diffs.length ? `${diffs.length} change${diffs.length !== 1 ? 's' : ''} saved` : "Nothing changed", diffs.length ? "success" : "");
          return;
        }

        setSaving(false);
        showToast("Could not confirm saved changes from Supabase.", "error");
        return;
      }

      setRegistration(data.registration);
      setTeamInfo(data.team || null);
      const saved = {
        firstName: data.profile.first_name,
        lastName: data.profile.last_name,
        phone: data.registration.phone || "",
        age: data.registration.age || "",
        gender: data.registration.gender || "",
        school: data.registration.college_university || "",
        major: data.registration.major || "",
        year: data.registration.year_of_study || "",
        level: data.registration.level_of_study || "",
        teamStatus: data.registration.team_status || "",
        teamName: data.team?.isCreator ? data.team.teamName : "",
        teamCode: "",
        track: data.registration.intended_track || "",
        tshirt: data.registration.tshirt_size || "M",
        dietary: data.registration.dietary_restrictions || "",
        hearAbout: data.registration.referral_source || "",
        notes: data.registration.additional_info || "",
      };
      const newSession = { ...session, ...saved };
      setSession(newSession);
      localStorage.setItem("kuh_session", JSON.stringify(newSession));
      setSnapshot({ ...saved });
      populateForm(newSession);
      setSaving(false);
      setEditing(false);
      showToast(diffs.length ? `${diffs.length} change${diffs.length !== 1 ? 's' : ''} saved` : "Nothing changed", diffs.length ? "success" : "");
    }).catch(() => {
      setSaving(false);
    });
  };

  const handleRemoveTeamMember = async (memberUserId: string) => {
    if (!teamInfo) return;

    fetch(`${BACKEND_URL}/teams/${teamInfo.id}/members/${memberUserId}`, {
      method: "DELETE",
      headers: {
        Authorization: `Bearer ${session.token}`,
      },
    }).then(async response => {
      const data = await response.json();
      if (!data.success) {
        showToast(data.error || "Could not remove team member", "error");
        return;
      }

      setTeamInfo(data.team);
      showToast("Team member removed", "success");
    }).catch(() => {
      showToast("Could not remove team member", "error");
    });
  };

  const handleDeleteTeam = async () => {
    if (!teamInfo?.isCreator) return;

    setDeletingTeam(true);
    fetch(`${BACKEND_URL}/teams/${teamInfo.id}`, {
      method: "DELETE",
      headers: {
        Authorization: `Bearer ${session.token}`,
      },
    }).then(async response => {
      const data = await response.json();
      if (!data.success) {
        setDeletingTeam(false);
        showToast(data.error || "Team could not be deleted", "error");
        return;
      }

      const newSession = { ...session, teamStatus: "Solo", team: null };
      setTeamInfo(null);
      setTeamStatus("Solo");
      setTeamName("");
      setTeamCode("");
      setSnapshot((prev: any) => ({ ...prev, teamStatus: "Solo", teamName: "", teamCode: "" }));
      setSession(newSession);
      localStorage.setItem("kuh_session", JSON.stringify(newSession));
      setShowDeleteTeamModal(false);
      setDeletingTeam(false);
      showToast("Team deleted", "success");
    }).catch(() => {
      setDeletingTeam(false);
      showToast("Team could not be deleted", "error");
    });
  };

  const handleLeaveTeam = async () => {
    if (!teamInfo || teamInfo.isCreator) return;

    setLeavingTeam(true);
    try {
      const response = await fetch(`${BACKEND_URL}/my-team/leave`, {
        method: "POST",
        headers: { Authorization: `Bearer ${session.token}` },
      });
      const data = await response.json();
      if (!data.success) {
        showToast(data.error || "Could not leave the team", "error");
        return;
      }

      const newSession = { ...session, teamStatus: "Solo", team: null };
      setTeamInfo(null);
      setTeamStatus("Solo");
      setTeamCode("");
      setSnapshot((prev: any) => ({ ...prev, teamStatus: "Solo", teamCode: "" }));
      setSession(newSession);
      localStorage.setItem("kuh_session", JSON.stringify(newSession));
      setShowLeaveTeamModal(false);
      showToast("You left the team", "success");
    } catch {
      showToast("Could not leave the team", "error");
    } finally {
      setLeavingTeam(false);
    }
  };

  const copyTeamCode = async () => {
    if (!teamInfo?.teamCode) return;
    try {
      await navigator.clipboard.writeText(teamInfo.teamCode);
      setCodeCopied(true);
      setTimeout(() => setCodeCopied(false), 2000);
    } catch {
      showToast("Copy failed. Select the code and copy it manually.", "error");
    }
  };

  const handleResumeUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const problem = resumeFileError(file);
    if (problem) {
      showToast(problem, "error");
      return;
    }

    setResumeBusy(true);
    try {
      const response = await fetch(`${BACKEND_URL}/resume`, {
        method: "POST",
        headers: {
          "Content-Type": "application/octet-stream",
          Authorization: `Bearer ${session.token}`,
        },
        body: file,
      });
      const data = await response.json();
      if (!data.success) {
        showToast(data.error || "Resume could not be uploaded", "error");
        return;
      }
      setRegistration((prev: any) => ({ ...(prev || {}), resume_path: 'uploaded', resume_uploaded_at: data.resume.uploadedAt }));
      showToast("Resume uploaded", "success");
    } catch {
      showToast("Resume could not be uploaded", "error");
    } finally {
      setResumeBusy(false);
    }
  };

  const handleResumeView = async () => {
    // Open the tab right away (inside the click) so pop-up blockers allow it.
    const tab = window.open('', '_blank');
    try {
      const response = await fetch(`${BACKEND_URL}/resume`, {
        headers: { Authorization: `Bearer ${session.token}` },
      });
      const data = await response.json();
      if (!data.success || !data.resume?.url) {
        tab?.close();
        showToast(data.error || "No resume on file", "error");
        return;
      }
      if (tab) tab.location.replace(data.resume.url);
      else window.location.assign(data.resume.url);
    } catch {
      tab?.close();
      showToast("Resume could not be opened", "error");
    }
  };

  const handleResumeRemove = async () => {
    setResumeBusy(true);
    try {
      const response = await fetch(`${BACKEND_URL}/resume`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${session.token}` },
      });
      const data = await response.json();
      if (!data.success) {
        showToast(data.error || "Resume could not be removed", "error");
        return;
      }
      setRegistration((prev: any) => ({ ...(prev || {}), resume_path: null, resume_uploaded_at: null }));
      showToast("Resume removed", "success");
    } catch {
      showToast("Resume could not be removed", "error");
    } finally {
      setResumeBusy(false);
    }
  };

  const handleCancelRegistration = async () => {
    setCancelling(true);
    try {
      const response = await fetch(`${BACKEND_URL}/register`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${session.token}` },
      });
      const data = await response.json();
      if (!data.success) {
        showToast(data.error || "Registration could not be cancelled", "error");
        return;
      }

      // Only mark cancelled after the server confirms it.
      const newSession = { ...session, status: "Cancelled", registrationId: null, teamStatus: "Solo", team: null };
      setRegistration(null);
      setTeamInfo(null);
      setSession(newSession);
      localStorage.setItem("kuh_session", JSON.stringify(newSession));
      setShowCancelModal(false);
      showToast("Registration cancelled", "error");
    } catch {
      showToast("Could not reach the server. Your registration was not cancelled.", "error");
    } finally {
      setCancelling(false);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem("kuh_session");
    navigate('/?login=1');
  };

  if (loading || !session) return null;

  const sessionStatus = (session.status || "").toLowerCase();
  // "No Registration" = logged in, but the server has no registration for
  // this account (never finished, or cancelled on another device).
  const isCancelled = sessionStatus === "cancelled" || sessionStatus === "no registration";
  const hasRegistration = Boolean(registration || session.registrationId);
  const creatorLeavingTeam = Boolean(teamInfo?.isCreator && teamStatus !== 'Create a Team');
  const memberLeavingTeam = Boolean(teamInfo && !teamInfo.isCreator && (teamStatus === 'Solo' || teamStatus === 'Find at event' || teamStatus === 'Create a Team'));
  const memberSwitchingTeam = Boolean(teamInfo && !teamInfo.isCreator && teamStatus === 'Join a Team' && teamCode.trim());
  const rosterSlots = teamInfo
    ? Array.from({ length: teamInfo.maxMembers || 4 }, (_, i) => teamInfo.members[i] || null)
    : [];
  const hasResume = Boolean(registration?.resume_path);

  const trackLabel = TRACK_OPTIONS.find(t => t.value === session.track)?.label || session.track || "—";
  const summaryItems: [string, string][] = [
    ["Name", `${session.firstName || ""} ${session.lastName || ""}`.trim() || "—"],
    ["Email", session.email || "—"],
    ["Phone", session.phone || "—"],
    ["Age", session.age ? String(session.age) : "—"],
    ["School", session.school || "—"],
    ["Major", session.major || "—"],
    ["Year", session.year || "—"],
    ["Level", session.level || "—"],
    ["Track", trackLabel],
    ["T-Shirt", session.tshirt || "—"],
    ["Team Status", session.teamStatus || "—"],
    ["Dietary", session.dietary || "None"],
  ];

  const cancelEditing = () => {
    populateForm(session);
    setEditing(false);
  };

  return (
    <div className="kp-page kd">
      <header className="kp-topbar">
        <Link to="/" className="kp-logo">
          <img src="/uploads/hackathon_logo2026.png" alt="" />
          <span>KeanUHackThis</span>
        </Link>
        <button type="button" className="hero-btn hero-btn-secondary kp-btn-sm" id="logoutBtn" onClick={handleLogout}>
          Log out
        </button>
      </header>

      <main className="kp-main">
        <section className="kd-hero" id="dash-hero">
          <p className="kp-kicker">KeanUHackThis 2027 · My Dashboard</p>
          <h1 className="kp-title" id="dash-title">
            <span>Hi,</span> <strong>{session.firstName || "Hacker"}!</strong>
          </h1>
          <span className={`kp-pill kd-status ${isCancelled ? 'is-bad' : ''}`} id="status-chip">
            <span className="dot"></span>
            <span id="status-text">{isCancelled ? (sessionStatus === "cancelled" ? 'Cancelled' : 'Not registered') : hasRegistration ? 'Registered' : 'No Registration'}</span>
          </span>
        </section>

        <div className="kd-body" id="dash-body">
          {isCancelled ? (
            <div className="kp-card dash-card kd-center" id="card-cancelled">
              <h2 className="kp-card-title">
                {sessionStatus === "cancelled" ? "Registration cancelled" : "You're not registered"}
              </h2>
              <p className="kp-text kp-muted">
                {sessionStatus === "cancelled"
                  ? "Your spot at KeanUHackThis 2027 has been released. If you'd like to attend, you can re-register while spots are still available."
                  : "Your account exists, but there's no registration on it. Finish registering to secure your spot."}
              </p>
              <div className="kp-actions kd-center-actions">
                <Link to="/register" className="hero-btn hero-btn-primary">
                  Register now <span aria-hidden="true">&rarr;</span>
                </Link>
              </div>
            </div>
          ) : (
            <>
              {teamInfo && (
                <div className="kp-card dash-card" id="card-team-roster">
                  <div className="kp-card-head">
                    <h2 className="kp-card-title">Your Team</h2>
                    <span className="kp-pill">{teamInfo.memberCount} / {teamInfo.maxMembers} members</span>
                  </div>

                  <div className="kd-team-name">{teamInfo.teamName}</div>
                  <p className="kp-text kp-muted kd-team-meta">Creator: {teamInfo.creatorName}</p>

                  {teamInfo.isCreator && teamInfo.teamCode && (
                    <div className="kp-box kd-code-box">
                      <span className="kp-label">Team code (case-sensitive)</span>
                      <div className="kp-code-row">
                        <span className="kp-code">{teamInfo.teamCode}</span>
                        <button type="button" className="hero-btn hero-btn-tertiary kp-btn-sm" onClick={copyTeamCode}>
                          {codeCopied ? 'Copied!' : 'Copy code'}
                        </button>
                      </div>
                    </div>
                  )}

                  <ol className="kd-slots">
                    {rosterSlots.map((member: any, index: number) => member ? (
                      <li className="kd-slot" key={member.userId}>
                        <span className="kd-slot-num">{index + 1}</span>
                        <div className="kd-slot-info">
                          <div className="kd-slot-name">
                            {member.name}
                            {member.isCreator && <span className="kd-tag">Creator</span>}
                          </div>
                          <div className="kd-slot-email">{member.email || 'Email unavailable'}</div>
                        </div>
                        {teamInfo.isCreator && !member.isCreator && (
                          <button type="button" className="hero-btn hero-btn-tertiary kp-btn-sm kp-btn-danger" onClick={() => handleRemoveTeamMember(member.userId)}>
                            Remove
                          </button>
                        )}
                      </li>
                    ) : (
                      <li className="kd-slot is-empty" key={`empty-${index}`}>
                        <span className="kd-slot-num">{index + 1}</span>
                        <div className="kd-slot-info">
                          <div className="kd-slot-name">Open slot</div>
                        </div>
                      </li>
                    ))}
                  </ol>

                  <div className="kp-actions kd-card-foot">
                    {teamInfo.isCreator ? (
                      <button type="button" className="hero-btn hero-btn-tertiary kp-btn-sm kp-btn-danger" onClick={() => setShowDeleteTeamModal(true)}>
                        Delete team
                      </button>
                    ) : (
                      <button type="button" className="hero-btn hero-btn-tertiary kp-btn-sm kp-btn-danger" onClick={() => setShowLeaveTeamModal(true)}>
                        Leave team
                      </button>
                    )}
                  </div>
                </div>
              )}

              <div className="kp-card dash-card" id="card-team">
                <div className="kp-card-head">
                  <h2 className="kp-card-title">{editing ? 'Edit Details' : 'My Registration'}</h2>
                  {!editing && (
                    <button type="button" className="hero-btn hero-btn-secondary kp-btn-sm" onClick={() => setEditing(true)}>
                      Edit details
                    </button>
                  )}
                </div>

                {!editing ? (
                  <dl className="kd-summary">
                    {summaryItems.map(([label, value]) => (
                      <div className={`kd-summary-item ${label === 'Email' ? 'is-wide' : ''}`} key={label}>
                        <dt>{label}</dt>
                        <dd>{value}</dd>
                      </div>
                    ))}
                  </dl>
                ) : (
                  <div className="kd-form">
                    <div className="edit-grid">
                      <div className="field-group">
                        <label className="field-label" htmlFor="d-firstName">First Name</label>
                        <input type="text" id="d-firstName" value={firstName} onChange={e => setFirstName(e.target.value)} />
                      </div>

                      <div className="field-group">
                        <label className="field-label" htmlFor="d-lastName">Last Name</label>
                        <input type="text" id="d-lastName" value={lastName} onChange={e => setLastName(e.target.value)} />
                      </div>

                      <div className="field-group full">
                        <label className="field-label" htmlFor="d-email">Email (can't be changed)</label>
                        <input type="email" id="d-email" value={session.email} disabled readOnly />
                      </div>

                      <div className="field-group">
                        <label className="field-label" htmlFor="d-phone">Phone</label>
                        <input type="tel" id="d-phone" value={phone} onChange={e => setPhone(e.target.value)} placeholder="(555) 123-4567" />
                      </div>

                      <div className="field-group">
                        <label className="field-label" htmlFor="d-age">Age</label>
                        <input type="number" id="d-age" value={age} onChange={e => setAge(e.target.value)} min="18" max="99" />
                      </div>

                      <div className="field-group field-autocomplete" ref={schoolWrapRef}>
                        <label className="field-label" htmlFor="d-school">University / School</label>
                        <input type="text" id="d-school" value={school} onChange={e => handleSchoolChange(e.target.value)} placeholder="Search university..." autoComplete="off" />
                        <div className={`autocomplete-list ${showSchoolMatches ? 'open' : ''}`}>
                          {schoolMatches.map((m, idx) => (
                            <div key={idx} className="autocomplete-item" onClick={() => {
                              setSchool(m.n);
                              setShowSchoolMatches(false);
                            }}>
                              {m.n}
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="field-group field-autocomplete" ref={majorWrapRef}>
                        <label className="field-label" htmlFor="d-major">Major</label>
                        <input type="text" id="d-major" value={major} onChange={e => handleMajorChange(e.target.value)} placeholder="Search major..." autoComplete="off" />
                        <div className={`autocomplete-list ${showMajorMatches ? 'open' : ''}`}>
                          {majorMatches.map((m, idx) => (
                            <div key={idx} className="autocomplete-item" onClick={() => {
                              setMajor(m.n);
                              setShowMajorMatches(false);
                            }}>
                              {m.n}
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="field-group">
                        <label className="field-label" htmlFor="d-year">Year of Study</label>
                        <select id="d-year" value={year} onChange={e => setYear(e.target.value)}>
                          <option value="Freshman">Freshman</option>
                          <option value="Sophomore">Sophomore</option>
                          <option value="Junior">Junior</option>
                          <option value="Senior">Senior</option>
                          <option value="Graduate">Graduate</option>
                        </select>
                      </div>

                      <div className="field-group">
                        <label className="field-label" htmlFor="d-level">Level of Study</label>
                        <select id="d-level" value={level} onChange={e => setLevel(e.target.value)}>
                          <option value="Undergraduate">Undergraduate</option>
                          <option value="Graduate">Graduate</option>
                          <option value="Bootcamp/Other">Bootcamp / Other</option>
                        </select>
                      </div>

                      <div className="field-group">
                        <label className="field-label" htmlFor="d-teamStatus">Team Status</label>
                        <select id="d-teamStatus" value={teamStatus} onChange={e => handleTeamStatusChange(e.target.value)}>
                          <option value="Solo">Solo (No team yet)</option>
                          <option value="Find at event">I want to find a team at the event</option>
                          <option value="Create a Team">Create a Team</option>
                          <option value="Join a Team">Join an Existing Team</option>
                        </select>
                      </div>

                      <div className="field-group">
                        <label className="field-label" htmlFor="d-track">Preferred Track</label>
                        <select id="d-track" value={track} onChange={e => setTrack(e.target.value)}>
                          {!track && <option value="">Select a track...</option>}
                          {TRACK_OPTIONS.map(t => (
                            <option key={t.value} value={t.value}>{t.label}</option>
                          ))}
                        </select>
                      </div>

                      <div className={`team-extra ${teamStatus === 'Create a Team' ? 'visible' : ''}`} id="d-team-extra">
                        <div className="field-group">
                          <label className="field-label" htmlFor="d-teamName">Team Name</label>
                          <input type="text" id="d-teamName" placeholder="e.g. ByteStorm" value={teamName} onChange={e => setTeamName(e.target.value)} maxLength={TEAM_NAME_MAX_LENGTH} />
                          <span className="field-hint">
                            {teamInfo?.isCreator
                              ? 'Changing the name keeps the same team code.'
                              : "You'll be member #1 and get a 6-character code to share after you save."}
                          </span>
                        </div>
                      </div>

                      <div className={`team-extra ${teamStatus === 'Join a Team' ? 'visible' : ''}`}>
                        <div className="field-group">
                          <label className="field-label" htmlFor="d-teamCode">Team Code</label>
                          <input
                            type="text"
                            id="d-teamCode"
                            className="kd-code-input"
                            placeholder="e.g. aB3dE9"
                            value={teamCode}
                            onChange={e => setTeamCode(e.target.value)}
                            maxLength={6}
                            autoComplete="off"
                            autoCapitalize="off"
                            autoCorrect="off"
                            spellCheck={false}
                          />
                          <span className="field-hint">
                            {teamInfo && !teamInfo.isCreator
                              ? `You're on ${teamInfo.teamName}. Only enter a code if you want to switch teams.`
                              : "Enter the code your team creator shared with you. It's case-sensitive."}
                          </span>
                        </div>
                      </div>

                      <div className="field-group">
                        <label className="field-label" htmlFor="d-tshirt">T-Shirt Size</label>
                        <select id="d-tshirt" value={tshirt} onChange={e => setTshirt(e.target.value)}>
                          <option value="S">S</option><option value="M">M</option>
                          <option value="L">L</option><option value="XL">XL</option><option value="XXL">XXL</option>
                        </select>
                      </div>

                      <div className="field-group">
                        <label className="field-label" htmlFor="d-gender">Gender</label>
                        <select id="d-gender" value={gender} onChange={e => setGender(e.target.value)}>
                          <option value="">Prefer not to say</option>
                          <option value="Male">Male</option>
                          <option value="Female">Female</option>
                          <option value="Non-binary">Non-binary</option>
                          <option value="Prefer not to say">Prefer not to say</option>
                        </select>
                      </div>

                      <div className="field-group full">
                        <label className="field-label" htmlFor="d-hearAbout">How did you hear about us?</label>
                        <select id="d-hearAbout" value={hearAbout} onChange={e => setHearAbout(e.target.value)}>
                          <option value="">Select one...</option>
                          <option value="Friend/Teammate">Friend / Teammate</option>
                          <option value="Professor/Class">Professor / Class</option>
                          <option value="Social Media">Social Media</option>
                          <option value="Campus Flyer">Campus Flyer</option>
                          <option value="Club/Organization">Club / Organization</option>
                          <option value="Other">Other</option>
                        </select>
                      </div>

                      <div className="field-group full">
                        <span className="field-label">Dietary Restrictions / Allergies</span>
                        <div className="dietary-grid">
                          {DIETARY_OPTIONS.map(d => (
                            <label className="diet-check" key={d}>
                              <input type="checkbox" checked={dietary.includes(d)} onChange={e => handleDietaryChange(d, e.target.checked)} /> {d}
                            </label>
                          ))}
                        </div>
                        <div className={`dietary-other-wrap ${dietary.includes("Other") ? 'visible' : ''}`}>
                          <input type="text" aria-label="Other dietary restriction" placeholder="Please specify…" value={dietaryOtherText} onChange={e => setDietaryOtherText(e.target.value)} />
                        </div>
                      </div>

                      <div className="field-group full">
                        <label className="field-label" htmlFor="d-notes">Anything else we should know?</label>
                        <textarea id="d-notes" value={notes} onChange={e => setNotes(e.target.value)} placeholder="Accommodations, special hardware requests, etc."></textarea>
                      </div>
                    </div>

                    {creatorLeavingTeam && (
                      <div className="kp-notice is-danger">
                        Saving this will delete your current team and remove every teammate from it.
                      </div>
                    )}
                    {memberLeavingTeam && (
                      <div className="kp-notice is-danger">
                        Saving this will remove you from {teamInfo.teamName}.
                      </div>
                    )}
                    {memberSwitchingTeam && (
                      <div className="kp-notice is-danger">
                        Saving this will move you from {teamInfo.teamName} to the team with this code.
                      </div>
                    )}

                    <div className="kp-actions">
                      <button type="button" className="hero-btn hero-btn-primary" onClick={handleSave} disabled={saving}>
                        {saving ? 'Saving...' : 'Save changes'}
                      </button>
                      <button type="button" className="hero-btn hero-btn-tertiary" onClick={cancelEditing} disabled={saving}>
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                {showDiff && (
                  <div className="kd-diff">
                    <div className="kd-diff-title">
                      {changes.length === 0 ? 'No changes detected' : `${changes.length} change${changes.length !== 1 ? 's' : ''} saved`}
                    </div>
                    {changes.map((c, i) => (
                      <div className="kd-diff-row" key={i}>
                        <span className="kd-diff-label">{c.label}</span>
                        <span className="kd-diff-old">{c.from}</span>
                        <span aria-hidden="true">&rarr;</span>
                        <span className="kd-diff-new">{c.to}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="kp-card dash-card" id="card-resume">
                <div className="kp-card-head">
                  <h2 className="kp-card-title">Resume</h2>
                  <span className="kp-pill">Optional</span>
                </div>
                <p className="kp-text">
                  <strong>{hasResume ? 'Resume on file' : 'No resume uploaded'}</strong>
                  {hasResume && registration?.resume_uploaded_at
                    ? ` · uploaded ${new Date(registration.resume_uploaded_at).toLocaleDateString()}`
                    : ''}
                </p>
                <p className="kp-text kp-muted kd-small">PDF or image (PNG, JPG, WEBP, HEIC...), max 5 MB.</p>
                <input ref={resumeInputRef} type="file" accept={RESUME_ACCEPT} onChange={handleResumeUpload} hidden />
                <div className="kp-actions kd-card-foot">
                  <button type="button" className="hero-btn hero-btn-primary kp-btn-sm" onClick={() => resumeInputRef.current?.click()} disabled={resumeBusy}>
                    {resumeBusy ? 'Working...' : hasResume ? 'Replace' : 'Upload resume'}
                  </button>
                  {hasResume && (
                    <button type="button" className="hero-btn hero-btn-tertiary kp-btn-sm" onClick={handleResumeView} disabled={resumeBusy}>
                      View
                    </button>
                  )}
                  {hasResume && (
                    <button type="button" className="hero-btn hero-btn-tertiary kp-btn-sm kp-btn-danger" onClick={handleResumeRemove} disabled={resumeBusy}>
                      Remove
                    </button>
                  )}
                </div>
              </div>

              <p className="kd-cancel-row">
                Can't make it anymore?{' '}
                <button type="button" className="kp-link-btn" onClick={() => setShowCancelModal(true)}>
                  Cancel my registration
                </button>
              </p>
            </>
          )}
        </div>
      </main>

      {showCancelModal && (
        <div className="kd-modal-overlay" role="dialog" aria-modal="true" aria-labelledby="kd-modal-cancel">
          <div className="kp-card kd-modal">
            <h2 className="kp-card-title" id="kd-modal-cancel">Cancel your registration?</h2>
            <p className="kp-text">This will remove your spot at KeanUHackThis 2027. Your account stays, and you can re-register if spots are still available.</p>
            <div className="kp-actions">
              <button type="button" className="hero-btn hero-btn-tertiary kp-btn-danger" onClick={handleCancelRegistration} disabled={cancelling}>
                {cancelling ? 'Cancelling...' : 'Yes, cancel it'}
              </button>
              <button type="button" className="hero-btn hero-btn-primary" onClick={() => setShowCancelModal(false)}>Keep my spot</button>
            </div>
          </div>
        </div>
      )}

      {showTeamStatusWarning && (
        <div className="kd-modal-overlay" role="dialog" aria-modal="true" aria-labelledby="kd-modal-status">
          <div className="kp-card kd-modal">
            <h2 className="kp-card-title" id="kd-modal-status">Leave Create a Team?</h2>
            <p className="kp-text">
              Your team will be deleted and teammates will not be in it if you go {pendingTeamStatus || "with this option"}. This will only happen after you save changes.
            </p>
            <div className="kp-actions">
              <button type="button" className="hero-btn hero-btn-tertiary kp-btn-danger" onClick={confirmTeamStatusChange}>Continue anyway</button>
              <button type="button" className="hero-btn hero-btn-primary" onClick={() => setShowTeamStatusWarning(false)}>Keep my team</button>
            </div>
          </div>
        </div>
      )}

      {showDeleteTeamModal && (
        <div className="kd-modal-overlay" role="dialog" aria-modal="true" aria-labelledby="kd-modal-delete">
          <div className="kp-card kd-modal">
            <h2 className="kp-card-title" id="kd-modal-delete">Delete this team?</h2>
            <p className="kp-text">This will permanently delete the team and remove every teammate from it. This cannot be undone.</p>
            <div className="kp-actions">
              <button type="button" className="hero-btn hero-btn-tertiary kp-btn-danger" onClick={handleDeleteTeam} disabled={deletingTeam}>
                {deletingTeam ? 'Deleting...' : 'Delete team'}
              </button>
              <button type="button" className="hero-btn hero-btn-primary" onClick={() => setShowDeleteTeamModal(false)}>Keep team</button>
            </div>
          </div>
        </div>
      )}

      {showLeaveTeamModal && (
        <div className="kd-modal-overlay" role="dialog" aria-modal="true" aria-labelledby="kd-modal-leave">
          <div className="kp-card kd-modal">
            <h2 className="kp-card-title" id="kd-modal-leave">Leave {teamInfo?.teamName || 'this team'}?</h2>
            <p className="kp-text">You'll be removed from the team and your team status will change to Solo. To rejoin, you'll need the team code from the creator again (if there's still room).</p>
            <div className="kp-actions">
              <button type="button" className="hero-btn hero-btn-tertiary kp-btn-danger" onClick={handleLeaveTeam} disabled={leavingTeam}>
                {leavingTeam ? 'Leaving...' : 'Leave team'}
              </button>
              <button type="button" className="hero-btn hero-btn-primary" onClick={() => setShowLeaveTeamModal(false)}>Stay</button>
            </div>
          </div>
        </div>
      )}

      <div className={`kd-toast ${toastType}`} ref={toastRef} role="status" aria-live="polite">{toastMsg}</div>
    </div>
  );
}
