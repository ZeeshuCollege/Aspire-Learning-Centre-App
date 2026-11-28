import React, { useState, useEffect, useRef } from 'react';
import { App as CapApp } from '@capacitor/app';
import { mockUsers, DEFAULT_GREY_AVATAR } from './lib/mockData';
import Header from './components/common/Header';
import BottomNav from './components/common/BottomNav';
import ScreenSlider from './components/common/ScreenSlider';
import LoginModal from './components/auth/LoginModal';
import NotificationsModal from './components/common/NotificationsModal';
import PermissionsModal from './components/common/PermissionsModal';
import OpeningScreen from './components/common/OpeningScreen';
import GlobalMobileAlertModal from './components/common/GlobalMobileAlertModal';
import CookieConsentBanner from './components/common/CookieConsentBanner';
import LegalCentreModal from './components/common/LegalCentreModal';
import { isFirstLaunch } from './lib/permissions';
import ErrorBoundary from './components/common/ErrorBoundary';
import { TopLoadingBar } from './components/common/LoadingSkeleton';
import {
  sendSystemNotification,
  subscribeToNoticeBroadcasts,
  getStoredNotices,
  saveStoredNotices,
  publishTargetedNotice,
  publishTargetedNoticesBatch
} from './lib/notificationService';
import { getStoredStudents } from './lib/userAuthStore';
import { useDataSync } from './lib/syncEvents';
import { openDocumentExternally } from './lib/cloudinaryStorage';
import { loadDatabaseFromSupabase } from './lib/supabaseStorage';
import { initFcmPushNotifications, syncFcmTokenWithUser } from './lib/fcmClient';
import { registerServiceWorker, syncWebPushSubscription } from './lib/webPushClient';

// Student Views
import StudentHome from './components/student/StudentHome';
import Timetable from './components/student/Timetable';
import StudyMaterial from './components/student/StudyMaterial';
import TestsView from './components/student/TestsView';
import StudentProfile from './components/student/StudentProfile';

// Teacher Views
import TeacherDashboard from './components/teacher/TeacherDashboard';
import MyBatches from './components/teacher/MyBatches';
import CreateTestModal from './components/teacher/CreateTestModal';
import TeacherPerformance from './components/teacher/TeacherPerformance';

// Parent Views
import ParentHome from './components/parent/ParentHome';
import AttendanceCalendar from './components/parent/AttendanceCalendar';
import ParentPerformance from './components/parent/ParentPerformance';
import ParentFees from './components/parent/ParentFees';

// Admin View (100% Mobile)
import AdminMobileDashboard from './components/admin/AdminMobileDashboard';
import AdminStudyAndTestMaterialModal from './components/admin/AdminStudyAndTestMaterialModal';
import { useSystemNavigation } from './lib/systemNavigation';

export default function App() {
  useSystemNavigation();
  const [currentRole, setCurrentRole] = useState(() => {
    try {
      return localStorage.getItem('aspire_user_role') || 'admin';
    } catch (e) {
      return 'admin';
    }
  });
  const [activeTab, setActiveTab] = useState('home');
  const [tabHistory, setTabHistory] = useState(['home']);
  const tabHistoryRef = useRef(['home']);
  useEffect(() => {
    tabHistoryRef.current = tabHistory;
  }, [tabHistory]);
  const [isTabLoading, setIsTabLoading] = useState(false);

  const handleTabChange = (newTab, isBack = false) => {
    if (!newTab) return;
    if (newTab !== activeTab) {
      setIsTabLoading(true);
      setActiveTab(newTab);
      setTimeout(() => {
        setIsTabLoading(false);
      }, 250);

      if (!isBack) {
        setTabHistory(prev => {
          if (newTab === 'home') {
            return ['home'];
          }
          if (prev[prev.length - 1] === newTab) return prev;
          return [...prev, newTab];
        });
        try {
          window.history.pushState({ tab: newTab }, '');
        } catch (e) {}
      }
    }
  };

  const [isLoginOpen, setIsLoginOpen] = useState(false);
  const [isCreateTestOpen, setIsCreateTestOpen] = useState(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [isPermissionsOpen, setIsPermissionsOpen] = useState(false);
  const [isGlobalLegalOpen, setIsGlobalLegalOpen] = useState(false);
  const [globalLegalTab, setGlobalLegalTab] = useState('privacy');

  useEffect(() => {
    let active = true;
    const syncCloudState = async () => {
      try {
        const res = await loadDatabaseFromSupabase();
        if (active && res?.hydrated) {
          window.dispatchEvent(new CustomEvent('aspire:cloud-notices-synced'));
        }
      } catch (err) {
        console.warn('[App] Supabase DB sync notice:', err?.message);
      }
    };

    syncCloudState();
    const intervalId = setInterval(syncCloudState, 25000);
    const handleFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        syncCloudState();
      }
    };
    window.addEventListener('focus', handleFocusOrVisible);
    document.addEventListener('visibilitychange', handleFocusOrVisible);

    let capListenerPromise = null;
    try {
      capListenerPromise = CapApp.addListener('appStateChange', ({ isActive }) => {
        if (isActive) syncCloudState();
      });
    } catch {}

    return () => {
      active = false;
      clearInterval(intervalId);
      window.removeEventListener('focus', handleFocusOrVisible);
      document.removeEventListener('visibilitychange', handleFocusOrVisible);
      if (capListenerPromise && typeof capListenerPromise.then === 'function') {
        capListenerPromise.then(handle => handle?.remove?.()).catch(() => {});
      }
    };
  }, []);

  const navigateToNoticeRef = useRef(null);

  useEffect(() => {
    const handleOpenLegal = (e) => {
      setGlobalLegalTab(e.detail?.tab || 'privacy');
      setIsGlobalLegalOpen(true);
    };
    const handleOpenNotifs = (e) => {
      const notifData = e?.detail?.data;
      if (notifData && (notifData.category || notifData.noticeId)) {
        if (notifData.noticeId) {
          setNotices(prev => prev.map(n => n.id === notifData.noticeId ? ({ ...n, read: true }) : n));
        }
        loadDatabaseFromSupabase().catch(() => {});
        if (typeof navigateToNoticeRef.current === 'function') {
          navigateToNoticeRef.current(notifData);
          return;
        }
      }
      setIsNotificationsOpen(true);
    };
    const handleSwMessage = (event) => {
      if (event?.data?.type === 'ASPIRE_NOTIFICATION_CLICK' && event?.data?.data) {
        window.dispatchEvent(new CustomEvent('aspire:open-notifications', {
          detail: { data: event.data.data }
        }));
      }
    };

    window.addEventListener('aspire:open-legal', handleOpenLegal);
    window.addEventListener('aspire:open-notifications', handleOpenNotifs);
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      registerServiceWorker();
      navigator.serviceWorker.addEventListener('message', handleSwMessage);
    }

    try {
      const params = new URLSearchParams(window.location.search);
      const notifCategory = params.get('notifCategory');
      const notifId = params.get('notifId');
      if (notifCategory || notifId) {
        window.dispatchEvent(new CustomEvent('aspire:open-notifications', {
          detail: { data: { noticeId: notifId || '', category: notifCategory || 'General' } }
        }));
        params.delete('notifCategory');
        params.delete('notifId');
        const nextQs = params.toString();
        const nextUrl = window.location.pathname + (nextQs ? `?${nextQs}` : '') + window.location.hash;
        window.history.replaceState({}, '', nextUrl);
      }
    } catch {}

    return () => {
      window.removeEventListener('aspire:open-legal', handleOpenLegal);
      window.removeEventListener('aspire:open-notifications', handleOpenNotifs);
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', handleSwMessage);
      }
    };
  }, []);
  const [notices, setNotices] = useState(() => getStoredNotices());

  useEffect(() => {
    saveStoredNotices(notices);
  }, [notices]);

  useDataSync(['notices'], () => {
    setNotices(getStoredNotices());
  });

  const [isTeacherUploadOpen, setIsTeacherUploadOpen] = useState(false);

  // Authentication & Opening Screen States
  const [isLoggedIn, setIsLoggedIn] = useState(() => {
    try {
      const saved = localStorage.getItem('aspire_is_logged_in');
      if (saved !== null) return saved === 'true';
      return false;
    } catch (e) {
      return false;
    }
  });

  const [showOpeningScreen, setShowOpeningScreen] = useState(true);
  const [isLandingFade, setIsLandingFade] = useState(false);

  // Profile loading & saving helper for Students, Teachers & Parents
  const getUserForRole = (role) => {
    const base = mockUsers[role] || mockUsers.admin;
    try {
      const saved = localStorage.getItem(`aspire_${role}_profile`);
      if (saved) {
        const parsed = JSON.parse(saved);
        return {
          ...base,
          ...parsed,
          avatar: parsed.avatar || base.avatar || DEFAULT_GREY_AVATAR
        };
      }
    } catch (e) {
      console.error(e);
    }
    return { ...base, avatar: base.avatar || DEFAULT_GREY_AVATAR };
  };

  // Active user profile matching current role (persists when logged in)
  const [currentUser, setCurrentUser] = useState(() => {
    try {
      const savedAuth = localStorage.getItem('aspire_is_logged_in');
      if (savedAuth === 'true') {
        const savedRole = localStorage.getItem('aspire_user_role') || 'admin';
        return getUserForRole(savedRole);
      }
    } catch (e) {}
    return null;
  });

  const handleUpdateAvatar = (newAvatar) => {
    if (currentUser?.id || currentUser?.email) {
      try {
        localStorage.setItem(`aspire_avatar_${currentUser.id || currentUser.email}`, newAvatar);
      } catch (e) {
        console.error(e);
      }
    }
    setCurrentUser(prev => prev ? { ...prev, avatar: newAvatar } : prev);
  };

  // Update & persist personal details for any role (Student, Teacher, Parent)
  const handleUpdateUser = (updatedData) => {
    setCurrentUser(prev => {
      const updated = { ...prev, ...updatedData };
      try {
        localStorage.setItem(`aspire_${currentRole}_profile`, JSON.stringify(updated));
        if (updated.course) {
          localStorage.setItem('aspire_user_course', updated.course);
        }
      } catch (e) {
        console.error(e);
      }
      return updated;
    });
  };

  // Register & synchronize device FCM push token with active user role/course
  useEffect(() => {
    if (!isLoggedIn) return;
    const activeUser = currentUser || getUserForRole(currentRole);
    initFcmPushNotifications(activeUser, currentRole, (pushNotification) => {
      loadDatabaseFromSupabase()
        .then((res) => {
          if (res?.hydrated) {
            window.dispatchEvent(new CustomEvent('aspire:cloud-notices-synced'));
          }
        })
        .catch(() => {});

      sendSystemNotification({
        title: pushNotification?.title || pushNotification?.data?.title || '📢 Aspire Learning Centre',
        message: pushNotification?.body || pushNotification?.data?.message || 'New notification received.',
        id: pushNotification?.data?.noticeId || Date.now(),
        category: pushNotification?.data?.category || 'General'
      });
    });
    syncFcmTokenWithUser(activeUser, currentRole);
    syncWebPushSubscription(activeUser, currentRole);
  }, [isLoggedIn, currentRole, currentUser]);

  const [classesSubTab, setClassesSubTab] = useState('schedule');

  // Normalize course strings across all variations (JEE, NEET, MHT-CET, 9th, 10th, 11th, 12th)
  const normalizeCourse = (raw) => {
    if (!raw || typeof raw !== 'string') return '';
    const s = raw.trim().toLowerCase();

    // Specific competitive exams
    if (s.includes('jee')) return 'jee';
    if (s.includes('neet')) return 'neet';
    if (s.includes('mht') || s.includes('cet')) return 'mht-cet';

    // Standard school grades
    if (s.includes('9th') || s === '9' || s.includes('std 9') || s.includes('class 9')) return '9th';
    if (s.includes('10th') || s === '10' || s.includes('std 10') || s.includes('class 10')) return '10th';
    if (s.includes('11th') || s === '11' || s.includes('std 11') || s.includes('class 11')) return '11th';
    if (s.includes('12th') || s === '12' || s.includes('std 12') || s.includes('class 12')) return '12th';

    return s.replace(/[^a-z0-9]/g, '');
  };

  // Filter notices strictly based on role, personal targeting, and enrolled course
  const isNoticeForUser = (notice, user, role) => {
    if (!notice) return false;
    if (role === 'admin') return true;

    // Optional role targeting (e.g. ['student', 'parent'])
    if (Array.isArray(notice.targetRoles) && notice.targetRoles.length > 0) {
      if (!notice.targetRoles.includes(role)) return false;
    }

    // Individual student/parent targeting (for personal attendance & fee alerts)
    if (notice.targetStudentId !== undefined || notice.targetStudentEmail || notice.targetStudentName) {
      const norm = (v) => String(v || '').trim().toLowerCase();
      const targetId = notice.targetStudentId !== undefined ? String(notice.targetStudentId) : '';
      const targetEmail = norm(notice.targetStudentEmail);
      const targetName = norm(notice.targetStudentName);

      if (role === 'student') {
        const uId = user?.id !== undefined ? String(user.id) : '';
        const uEmail = norm(user?.email);
        const uName = norm(user?.name);
        return Boolean(
          (targetId && uId && targetId === uId) ||
          (targetEmail && uEmail && targetEmail === uEmail) ||
          (targetName && uName && targetName === uName)
        );
      }

      if (role === 'parent') {
        const childId = user?.linkedChild?.id !== undefined ? String(user.linkedChild.id) : (user?.studentId !== undefined ? String(user.studentId) : '');
        const childEmail = norm(user?.linkedChild?.email || user?.studentEmail);
        const childName = norm(user?.linkedChild?.name || user?.childName || user?.studentName);
        if (childId || childEmail || childName) {
          return Boolean(
            (targetId && childId && targetId === childId) ||
            (targetEmail && childEmail && targetEmail === childEmail) ||
            (targetName && childName && targetName === childName)
          );
        }
      }

      if (role === 'teacher') {
        return false;
      }
    }

    // Teachers see general & academic institute notices
    if (role === 'teacher') return true;

    const targetCourses = notice.courses || notice.targetCourses;
    // If no course restriction or set to All Courses, visible to everyone
    if (!targetCourses || !Array.isArray(targetCourses) || targetCourses.length === 0) return true;
    if (targetCourses.some(t => {
      const s = String(t).trim().toLowerCase();
      return s === 'all' || s === 'all courses' || s === 'all batches';
    })) {
      return true;
    }

    // Resolve user course strictly for students and parents
    let userCourse = null;
    if (role === 'student') {
      userCourse = user?.course || user?.enrolledCourse;
      if (!userCourse) {
        try {
          const savedProfile = JSON.parse(localStorage.getItem('aspire_student_profile') || '{}');
          userCourse = savedProfile.course;
        } catch (e) {}
      }
      if (!userCourse) {
        userCourse = localStorage.getItem('aspire_user_course') || null;
      }
    } else if (role === 'parent') {
      userCourse = user?.linkedChild?.course || user?.linkedChild?.class || user?.linkedChildCourse || user?.course;
      if (!userCourse) {
        try {
          const savedProfile = JSON.parse(localStorage.getItem('aspire_parent_profile') || '{}');
          userCourse = savedProfile.linkedChild?.course || savedProfile.linkedChild?.class || savedProfile.linkedChildCourse || savedProfile.course;
        } catch (e) {}
      }
      if (!userCourse) {
        userCourse = localStorage.getItem('aspire_parent_child_course') || localStorage.getItem('aspire_user_course') || null;
      }
    }

    if (!userCourse) return false;

    const userCoursesArray = Array.isArray(userCourse) ? userCourse : [userCourse];
    const normalizedUserCourses = userCoursesArray.map(normalizeCourse).filter(Boolean);

    if (normalizedUserCourses.length === 0) return false;

    return targetCourses.some(target => {
      const normTarget = normalizeCourse(target);
      return normalizedUserCourses.includes(normTarget);
    });
  };

  const visibleNotices = notices.filter(n => isNoticeForUser(n, currentUser, currentRole));
  const unreadNoticesCount = visibleNotices.filter(n => !n.read).length;

  const handleMarkAllNoticesRead = () => {
    setNotices(prev => prev.map(n => ({ ...n, read: true })));
  };

  const navigateToNoticeSection = (noticeOrData, roleOverride) => {
    const role = roleOverride || currentRole || localStorage.getItem('aspire_user_role') || 'student';
    const rawCat = String(noticeOrData?.category || '').trim().toLowerCase();
    setShowOpeningScreen(false);
    setIsNotificationsOpen(false);

    if (role === 'student') {
      if (rawCat === 'test' || rawCat === 'exam' || rawCat === 'marks') {
        handleTabChange('tests');
      } else if (rawCat === 'material' || rawCat === 'solution') {
        handleTabChange('materials');
      } else if (rawCat === 'timetable') {
        setClassesSubTab('schedule');
        handleTabChange('classes');
      } else if (rawCat === 'attendance') {
        setClassesSubTab('attendance');
        handleTabChange('classes');
      } else {
        handleTabChange('home');
      }
      return;
    }

    if (role === 'parent') {
      if (rawCat === 'attendance') {
        handleTabChange('child');
      } else if (rawCat === 'test' || rawCat === 'exam' || rawCat === 'marks') {
        handleTabChange('performance');
      } else if (rawCat === 'fee') {
        handleTabChange('fees');
      } else {
        handleTabChange('home');
      }
      return;
    }

    if (role === 'teacher') {
      if (rawCat === 'test' || rawCat === 'exam' || rawCat === 'attendance') {
        handleTabChange('batches');
      } else if (rawCat === 'marks') {
        handleTabChange('performance');
      } else {
        handleTabChange('home');
      }
      return;
    }

    if (role === 'admin') {
      handleTabChange('home');
      window.dispatchEvent(new CustomEvent('aspire:admin-open-section', {
        detail: { category: noticeOrData?.category || 'General' }
      }));
    }
  };

  navigateToNoticeRef.current = navigateToNoticeSection;

  const handleNoticeClick = (id, noticeObj) => {
    const targetNotice = noticeObj || notices.find(n => n.id === id);
    setNotices(prev => prev.map(n => n.id === id ? ({ ...n, read: true }) : n));
    if (targetNotice) {
      navigateToNoticeSection(targetNotice);
    } else {
      setIsNotificationsOpen(false);
    }
  };

  // Teacher submits attendance → generate targeted live notifications for respective parents & students
  const handleAttendanceSubmit = ({ batchName, subject, time, students }) => {
    const today = new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
    const storedStudents = getStoredStudents();
    const newNotifs = (students || []).map(s => {
      const matched = storedStudents.find(st => String(st.id) === String(s.id) || (st.name && st.name === s.name));
      const studentCourse = s.course || matched?.course || batchName;
      const isAbsent = s.status === 'Absent';
      return {
        id: `att-${s.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: isAbsent ? `⚠️ Attendance Alert: ${s.name} Absent` : `✅ Attendance: ${s.name} Present`,
        message: isAbsent
          ? `Parent Alert: ${s.name} was marked ABSENT for today's ${time} ${subject} class (${batchName}). Please contact institute if this is an error.`
          : `${s.name} attended today's ${time} ${subject} class (${batchName}). Marked by faculty.`,
        category: 'Attendance',
        courses: studentCourse ? [studentCourse] : ['All Courses'],
        targetRoles: ['student', 'parent'],
        targetStudentId: s.id,
        targetStudentName: s.name,
        targetStudentEmail: s.email || matched?.email,
        priority: isAbsent ? 'high' : 'normal',
        timestamp: 'Just now',
        date: today,
        read: false
      };
    });
    const published = publishTargetedNoticesBatch(newNotifs);
    if (published.length > 0) {
      setNotices(getStoredNotices());
    }
  };

  // Listen for admin attendance corrections
  useEffect(() => {
    const handleAttendanceChange = (e) => {
      if (e.detail?.updatedBy === 'admin') {
        const today = new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
        const { studentId, newStatus } = e.detail;
        const storedStudents = getStoredStudents();
        const matched = storedStudents.find(st => String(st.id) === String(studentId));
        publishTargetedNotice({
          id: `admin-att-${studentId}-${Date.now()}`,
          title: `Attendance Corrected: ${matched?.name || `Student #${studentId}`}`,
          message: `Attendance status for ${matched?.name || `student #${studentId}`} was updated to ${newStatus} by Institute Admin.`,
          category: 'Attendance',
          courses: matched?.course ? [matched.course] : ['All Courses'],
          targetRoles: ['student', 'parent'],
          targetStudentId: studentId,
          targetStudentName: matched?.name,
          targetStudentEmail: matched?.email,
          priority: newStatus === 'Absent' ? 'high' : 'normal',
          timestamp: 'Just now',
          date: today,
          read: false
        });
        setNotices(getStoredNotices());
      }
    };
    window.addEventListener('aspire:attendance-updated', handleAttendanceChange);
    return () => window.removeEventListener('aspire:attendance-updated', handleAttendanceChange);
  }, []);

  // Listen for admin fee alerts and persist/broadcast targeted notice
  useEffect(() => {
    const handleFeeAlert = (e) => {
      if (e.detail?.notice) {
        publishTargetedNotice(e.detail.notice);
        setNotices(getStoredNotices());
      }
    };
    window.addEventListener('aspire:fee-alert', handleFeeAlert);
    return () => window.removeEventListener('aspire:fee-alert', handleFeeAlert);
  }, []);

  // Listen for live broadcast notices & Cloudinary updates (cross-tab + cross-device sync)
  useEffect(() => {
    // Helper to safely trigger notification if user matches targeting and has not been alerted yet
    const notifyIfApplicable = (notice) => {
      if (!notice) return;
      const activeRole = localStorage.getItem('aspire_user_role') || currentRole || 'student';
      if (activeRole === 'admin') return; // Posting admin does not get popup notifications

      const activeUser = currentUser || getUserForRole(activeRole);
      const applies = isNoticeForUser(notice, activeUser, activeRole);
      if (!applies) return;

      try {
        const alerted = JSON.parse(localStorage.getItem('aspire_alerted_notices') || '[]');
        if (!alerted.includes(notice.id)) {
          alerted.push(notice.id);
          localStorage.setItem('aspire_alerted_notices', JSON.stringify(alerted.slice(-120)));
          sendSystemNotification({
            title: `📢 ${notice.title || 'Aspire Notice'}`,
            message: notice.message || 'New announcement posted by Institute Admin.',
            id: notice.id,
            category: notice.category
          });
        }
      } catch (e) {
        sendSystemNotification({
          title: `📢 ${notice.title || 'Aspire Notice'}`,
          message: notice.message || 'New announcement posted by Institute Admin.',
          id: notice.id,
          category: notice.category
        });
      }
    };

    const notifyPendingCloudNotices = () => {
      const latest = getStoredNotices();
      setNotices(latest);
      latest.filter(n => !n.read).slice(0, 5).forEach(notifyIfApplicable);
    };

    // 1. BroadcastChannel / CustomEvent listener (new + delete)
    const unsubscribe = subscribeToNoticeBroadcasts(
      (incomingNotice) => {
        setNotices(prev => {
          if (prev.some(n => n.id === incomingNotice.id)) return prev;
          return [incomingNotice, ...prev];
        });
        notifyIfApplicable(incomingNotice);
      },
      (deletedId) => {
        setNotices(prev => prev.filter(n => n.id !== deletedId));
      }
    );

    // 2. LocalStorage storage event for multi-tab on same machine
    const handleStorageChange = (e) => {
      if (e.key === 'aspire_notices_list' && e.newValue) {
        notifyPendingCloudNotices();
      }
    };
    window.addEventListener('storage', handleStorageChange);
    window.addEventListener('aspire:cloud-notices-synced', notifyPendingCloudNotices);

    return () => {
      unsubscribe();
      window.removeEventListener('storage', handleStorageChange);
      window.removeEventListener('aspire:cloud-notices-synced', notifyPendingCloudNotices);
    };
  }, [currentUser, currentRole]);

  // State refs for the back button listener to prevent stale closures
  // State refs for the back button listener to prevent stale closures
  const activeTabRef = useRef(activeTab);
  const isLoginOpenRef = useRef(isLoginOpen);
  const isCreateTestOpenRef = useRef(isCreateTestOpen);
  const isNotificationsOpenRef = useRef(isNotificationsOpen);
  const isPermissionsOpenRef = useRef(isPermissionsOpen);
  const isTeacherUploadOpenRef = useRef(isTeacherUploadOpen);
  const showOpeningScreenRef = useRef(showOpeningScreen);
  const isLoggedInRef = useRef(isLoggedIn);
  const lastBackHandledTimeRef = useRef(0);
  const lastExitTapTimeRef = useRef(0);
  const [backToastMessage, setBackToastMessage] = useState('');

  useEffect(() => { activeTabRef.current = activeTab; }, [activeTab]);
  useEffect(() => { isLoginOpenRef.current = isLoginOpen; }, [isLoginOpen]);
  useEffect(() => { isCreateTestOpenRef.current = isCreateTestOpen; }, [isCreateTestOpen]);
  useEffect(() => { isNotificationsOpenRef.current = isNotificationsOpen; }, [isNotificationsOpen]);
  useEffect(() => { isPermissionsOpenRef.current = isPermissionsOpen; }, [isPermissionsOpen]);
  useEffect(() => { isTeacherUploadOpenRef.current = isTeacherUploadOpen; }, [isTeacherUploadOpen]);
  useEffect(() => { showOpeningScreenRef.current = showOpeningScreen; }, [showOpeningScreen]);
  useEffect(() => { isLoggedInRef.current = isLoggedIn; }, [isLoggedIn]);

  // First-time download/launch check: automatically prompt for mobile device permissions once entered
  useEffect(() => {
    if (isFirstLaunch() && !showOpeningScreen && isLoggedIn) {
      const timer = setTimeout(() => {
        setIsPermissionsOpen(true);
      }, 600);
      return () => clearTimeout(timer);
    }
  }, [showOpeningScreen, isLoggedIn]);



  // Unified Android hardware & swipe-gesture back navigation
  useEffect(() => {
    const handleBackNavigation = () => {
      const now = Date.now();
      // 1. Throttle rapid duplicate events (e.g. Capacitor backButton + WebView popstate within 380ms)
      if (now - lastBackHandledTimeRef.current < 380) {
        return;
      }
      lastBackHandledTimeRef.current = now;

      // 2. Give child modals, sheets, or drill-downs first priority to close
      let handledByChild = false;
      const event = new CustomEvent('app:back', {
        cancelable: true,
        detail: {
          markHandled: () => { handledByChild = true; }
        }
      });
      window.dispatchEvent(event);
      if (handledByChild) {
        lastExitTapTimeRef.current = 0;
        return;
      }

      // 3. Global in-app modals / overlays
      if (isPermissionsOpenRef.current) {
        setIsPermissionsOpen(false);
        lastExitTapTimeRef.current = 0;
        return;
      }
      if (isTeacherUploadOpenRef.current) {
        setIsTeacherUploadOpen(false);
        lastExitTapTimeRef.current = 0;
        return;
      }
      if (isNotificationsOpenRef.current) {
        setIsNotificationsOpen(false);
        lastExitTapTimeRef.current = 0;
        return;
      }
      if (isCreateTestOpenRef.current) {
        setIsCreateTestOpen(false);
        lastExitTapTimeRef.current = 0;
        return;
      }
      if (isLoginOpenRef.current) {
        setIsLoginOpen(false);
        lastExitTapTimeRef.current = 0;
        return;
      }

      // 4. Welcome / Opening screen
      if (showOpeningScreenRef.current) {
        if (isLoggedInRef.current) {
          setShowOpeningScreen(false);
          setActiveTab('home');
          setTabHistory(['home']);
          tabHistoryRef.current = ['home'];
          lastExitTapTimeRef.current = 0;
          return;
        } else {
          if (now - lastExitTapTimeRef.current < 2000) {
            try {
              CapApp.exitApp();
            } catch (err) {}
          } else {
            lastExitTapTimeRef.current = now;
            setBackToastMessage('Press back again to exit');
            setTimeout(() => setBackToastMessage(''), 2000);
          }
          return;
        }
      }

      // 5. UNWIND SCREEN NAVIGATION HISTORY STEP BY STEP:
      // "When a user backs from a screen he/she will be directed to it's previous screen from where they came.
      // It will go on until the user hits the home screen at the very end and then the app will close."
      const currentStack = tabHistoryRef.current;
      if (currentStack && currentStack.length > 1) {
        const newStack = [...currentStack];
        newStack.pop();
        const prevScreen = newStack[newStack.length - 1] || 'home';

        tabHistoryRef.current = newStack;
        setTabHistory(newStack);

        handleTabChange(prevScreen, true);
        lastExitTapTimeRef.current = 0;
        return;
      }

      // Safety check: if user is not on 'home' but stack length <= 1
      if (activeTabRef.current !== 'home') {
        const homeStack = ['home'];
        tabHistoryRef.current = homeStack;
        setTabHistory(homeStack);
        handleTabChange('home', true);
        lastExitTapTimeRef.current = 0;
        return;
      }

      // 6. User has reached the HOME screen at the very end:
      // Safe exit only after pressing back a second time within 2 seconds
      if (now - lastExitTapTimeRef.current < 2000) {
        try {
          CapApp.exitApp();
        } catch (err) {
          // Web browser fallback
        }
      } else {
        lastExitTapTimeRef.current = now;
        setBackToastMessage('Press back again to exit');
        setTimeout(() => setBackToastMessage(''), 2000);
      }
    };

    // Native Capacitor back button (handles hardware back button + Android gesture back)
    let capBackListener = null;
    try {
      CapApp.addListener('backButton', () => {
        handleBackNavigation();
      }).then(listener => {
        capBackListener = listener;
      }).catch(() => {});
    } catch (e) {}

    // Web / browser popstate listener (for browser back button / swipe back)
    const handlePopState = () => {
      handleBackNavigation();
    };
    window.addEventListener('popstate', handlePopState);

    return () => {
      if (capBackListener && capBackListener.remove) {
        capBackListener.remove();
      }
      window.removeEventListener('popstate', handlePopState);
    };
  }, []);


  const handleStudentNavigate = (tab) => {
    if (tab === 'attendance') {
      setClassesSubTab('attendance');
      handleTabChange('classes');
    } else if (tab === 'classes') {
      setClassesSubTab('schedule');
      handleTabChange('classes');
    } else {
      handleTabChange(tab);
    }
  };

  const handleLoginSuccess = (userAuth) => {
    const base = mockUsers[userAuth.role] || mockUsers.student;
    const userIdentifier = userAuth.id || userAuth.email;
    let userAvatar = userAuth.avatar;
    if (!userAvatar && userIdentifier) {
      try {
        userAvatar = localStorage.getItem(`aspire_avatar_${userIdentifier}`);
      } catch (e) {}
    }
    if (!userAvatar) {
      userAvatar = base.avatar || DEFAULT_GREY_AVATAR;
    }

    let matched = {
      ...base,
      ...userAuth,
      id: userAuth.id || base.id,
      name: userAuth.name || base.name,
      email: userAuth.email || base.email,
      phone: userAuth.phone !== undefined ? userAuth.phone : '',
      bloodGroup: userAuth.bloodGroup !== undefined ? userAuth.bloodGroup : '',
      role: userAuth.role || 'student',
      course: userAuth.course || (userAuth.role === 'student' ? base.course : ''),
      rollNumber: userAuth.rollNumber || base.rollNumber,
      avatar: userAvatar
    };
    if (matched.course) {
      try {
        localStorage.setItem('aspire_user_course', matched.course);
      } catch (e) {}
    }
    setCurrentRole(userAuth.role);
    setCurrentUser(matched);
    setIsLoggedIn(true);
    try {
      localStorage.setItem('aspire_is_logged_in', 'true');
      localStorage.setItem('aspire_user_role', userAuth.role);
      localStorage.setItem(`aspire_${userAuth.role}_profile`, JSON.stringify(matched));
    } catch (e) {}
    setActiveTab('home');
    setTabHistory(['home']);
    tabHistoryRef.current = ['home'];
    setShowOpeningScreen(false);
    setIsLandingFade(true);
    setTimeout(() => {
      setIsLandingFade(false);
    }, 850);
  };

  const handleLogout = () => {
    try {
      localStorage.removeItem('aspire_is_logged_in');
    } catch (e) {}
    setIsLoggedIn(false);
    setCurrentUser(null);
    setShowOpeningScreen(true);
    setIsLoginOpen(false);
    setActiveTab('home');
    setTabHistory(['home']);
    tabHistoryRef.current = ['home'];
  };

  const handleOpenExternalDoc = (item) => {
    openDocumentExternally(item?.attachmentUrl || item?.paperUrl || item?.url);
  };

  // Student Screens (5 Tabs matching BottomNav)
  const studentTabs = [
    {
      id: 'home',
      component: (
        <StudentHome
          user={currentUser || mockUsers.student}
          onNavigate={handleStudentNavigate}
          onOpenTestPaper={handleOpenExternalDoc}
        />
      )
    },
    {
      id: 'classes',
      component: (
        <Timetable initialSubTab={classesSubTab} />
      )
    },
    {
      id: 'tests',
      component: (
        <TestsView onOpenTestPaper={handleOpenExternalDoc} />
      )
    },
    {
      id: 'materials',
      component: (
        <StudyMaterial onOpenViewer={handleOpenExternalDoc} />
      )
    },
    {
      id: 'profile',
      component: (
        <StudentProfile
          user={currentUser || mockUsers.student}
          onLogout={handleLogout}
          onUpdateAvatar={handleUpdateAvatar}
          onUpdateUser={handleUpdateUser}
          onOpenPermissions={() => setIsPermissionsOpen(true)}
        />
      )
    }
  ];

  // Teacher Screens (4 Tabs matching BottomNav)
  const teacherTabs = [
    {
      id: 'home',
      component: (
        <TeacherDashboard
          user={currentUser || mockUsers.teacher}
          onNavigate={handleTabChange}
          onOpenCreateTest={() => setIsCreateTestOpen(true)}
          onOpenUploadMaterial={() => setIsTeacherUploadOpen(true)}
        />
      )
    },
    {
      id: 'batches',
      component: (
        <MyBatches
          onSelectBatch={() => handleTabChange('performance')}
          onAttendanceSubmit={handleAttendanceSubmit}
        />
      )
    },
    {
      id: 'performance',
      component: (
        <TeacherPerformance />
      )
    },
    {
      id: 'profile',
      component: (
        <StudentProfile
          user={currentUser || mockUsers.teacher}
          onLogout={handleLogout}
          onUpdateAvatar={handleUpdateAvatar}
          onUpdateUser={handleUpdateUser}
          onOpenPermissions={() => setIsPermissionsOpen(true)}
        />
      )
    }
  ];

  // Parent Screens (5 Tabs matching BottomNav)
  const parentTabs = [
    {
      id: 'home',
      component: (
        <ParentHome
          user={currentUser || mockUsers.parent}
          onNavigate={handleTabChange}
          onOpenTestPaper={handleOpenExternalDoc}
        />
      )
    },
    {
      id: 'child',
      component: (
        <AttendanceCalendar />
      )
    },
    {
      id: 'performance',
      component: (
        <ParentPerformance onOpenTestPaper={handleOpenExternalDoc} />
      )
    },
    {
      id: 'fees',
      component: (
        <ParentFees />
      )
    },
    {
      id: 'profile',
      component: (
        <StudentProfile
          user={currentUser || mockUsers.parent}
          onLogout={handleLogout}
          onUpdateAvatar={handleUpdateAvatar}
          onUpdateUser={handleUpdateUser}
          onOpenPermissions={() => setIsPermissionsOpen(true)}
        />
      )
    }
  ];

  // Mobile Application Layout for all 4 roles (Student, Teacher, Parent, Admin)
  return (
    <div className="mobile-app-wrapper">
      {/* Sleek Top Loading Bar for smooth function transitions */}
      {isTabLoading && <TopLoadingBar />}

      {/* Universal Header */}
      <Header
        currentRole={currentRole}
        onOpenNotifications={() => setIsNotificationsOpen(true)}
        unreadCount={unreadNoticesCount}
      />

      {/* Main Role-Specific Viewport with Hardware-Accelerated Sliding Track */}
      <ErrorBoundary>
        <main
          key={isLandingFade ? 'landing-main' : 'default-main'}
          className={isLandingFade ? 'home-fade-landing' : ''}
          style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden', position: 'relative' }}
        >
          {/* STUDENT SCREENS */}
          {currentRole === 'student' && (
            <ScreenSlider
              activeTab={activeTab}
              tabs={studentTabs}
              onNavigate={handleTabChange}
              roleKey="student"
            />
          )}

          {/* TEACHER SCREENS */}
          {currentRole === 'teacher' && (
            <ScreenSlider
              activeTab={activeTab}
              tabs={teacherTabs}
              onNavigate={handleTabChange}
              roleKey="teacher"
            />
          )}

          {/* PARENT SCREENS */}
          {currentRole === 'parent' && (
            <ScreenSlider
              activeTab={activeTab}
              tabs={parentTabs}
              onNavigate={handleTabChange}
              roleKey="parent"
            />
          )}

          {/* ADMIN MOBILE SCREENS */}
          {currentRole === 'admin' && (
            <AdminMobileDashboard
              activeTab={activeTab}
              onNavigate={handleTabChange}
              onLogout={handleLogout}
              notices={notices}
              setNotices={setNotices}
            />
          )}
        </main>
      </ErrorBoundary>


      {/* Role-Specific Floating Mobile Bottom Navigation */}
      <BottomNav
        role={currentRole}
        activeTab={activeTab}
        setActiveTab={handleTabChange}
      />

      {/* Teacher Upload Study Material Modal */}
      <AdminStudyAndTestMaterialModal
        isOpen={isTeacherUploadOpen}
        onClose={() => setIsTeacherUploadOpen(false)}
      />

      {/* Teacher Create Test Modal */}
      <CreateTestModal
        isOpen={isCreateTestOpen}
        onClose={() => setIsCreateTestOpen(false)}
        onCreated={() => handleTabChange('batches')}
      />

      {/* Authentication & Password Reset Modal */}
      <LoginModal
        isOpen={isLoginOpen}
        onClose={() => setIsLoginOpen(false)}
        onLoginSuccess={handleLoginSuccess}
        defaultRole={currentRole}
      />

      {/* Announcements & Notifications Board Modal (0.5s Bottom-to-Top Pop-up) */}
      <NotificationsModal
        isOpen={isNotificationsOpen}
        onClose={() => setIsNotificationsOpen(false)}
        notices={visibleNotices}
        onMarkAllRead={handleMarkAllNoticesRead}
        onNoticeClick={handleNoticeClick}
      />

      {/* Device Permissions Onboarding & Management Modal */}
      <PermissionsModal
        isOpen={isPermissionsOpen}
        onClose={() => setIsPermissionsOpen(false)}
      />

      {/* Opening Screen (Splash / Welcome Screen) */}
      {showOpeningScreen && (
        <OpeningScreen
          isLoggedIn={isLoggedIn}
          onOpenLogin={() => setIsLoginOpen(true)}
          onProceed={() => setShowOpeningScreen(false)}
          onOpenLegal={(tab) => {
            setGlobalLegalTab(tab || 'privacy');
            setIsGlobalLegalOpen(true);
          }}
        />
      )}

      {/* Back to Exit Toast Banner */}
      {backToastMessage && (
        <div
          style={{
            position: 'fixed',
            bottom: '88px',
            left: '50%',
            transform: 'translateX(-50%)',
            background: 'rgba(15, 23, 42, 0.94)',
            color: '#ffffff',
            padding: '9px 18px',
            borderRadius: '9999px',
            fontSize: '12.5px',
            fontWeight: 700,
            zIndex: 99999,
            boxShadow: '0 6px 20px rgba(0, 0, 0, 0.28)',
            pointerEvents: 'none',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            gap: '7px',
            border: '1px solid rgba(255, 255, 255, 0.15)',
            letterSpacing: '0.01em',
            animation: 'fadeIn 0.18s ease-out',
            whiteSpace: 'nowrap'
          }}
        >
          <span>{backToastMessage}</span>
        </div>
      )}

      {/* Global Compact Mobile-Friendly Alert Modal */}
      <GlobalMobileAlertModal />

      {/* Cookie & Data Storage Consent Banner */}
      <CookieConsentBanner
        onOpenLegalModal={(tab) => {
          setGlobalLegalTab(tab || 'cookies');
          setIsGlobalLegalOpen(true);
        }}
      />

      {/* Unified In-App Legal, Compliance & Policy Centre */}
      <LegalCentreModal
        isOpen={isGlobalLegalOpen}
        onClose={() => setIsGlobalLegalOpen(false)}
        initialTab={globalLegalTab}
      />
    </div>
  );
}
