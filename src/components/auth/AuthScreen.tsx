import React, { useState, useEffect } from 'react';
import { useTheme } from '../../core/theme/ThemeContext';
import { TradeCategory, ContractorAccount, UserRole } from '../../types';
import { TRADE_CONFIGS, ALL_TRADE_KEYS } from '../../core/theme/tradeConfigs';
import { db } from '../../core/db/database';
import { hashCredential, verifyCredential } from '../../utils/cryptoUtils';
import { apiOwnerLogin, apiOwnerSignup, apiSupervisorLogin } from '../../services/apiClient';
import { syncSitesFromServer } from '../../core/sync/syncEngine';
import {
  HardHat,
  Wrench,
  Zap,
  Globe,
  ArrowRight,
  AlertCircle,
  Paintbrush,
  Hammer,
  Shield,
  ShieldAlert,
  Layers,
  Grid,
  Wind,
  Sparkles,
  Truck,
  ArrowLeft,
  ChevronDown,
  X,
  Loader2,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
} from 'lucide-react';

import { SiteSaathiLogo } from '../common/SiteSaathiLogo';

interface AuthScreenProps {
  onAuthenticated: (account: ContractorAccount, isNewAccount: boolean) => void;
  existingAccounts: ContractorAccount[];
  initialView?: 'onboarding' | 'login' | 'register';
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  onAuthenticated,
  existingAccounts,
  initialView,
}) => {
  const { setTrade, language, setLanguage } = useTheme();

  // Filter out explicit demo contractor IDs so only real accounts saved on this device appear
  const userSavedAccounts = existingAccounts.filter(
    (acc) => !['contractor-1', 'contractor-2', 'contractor-3', 'contractor-demo'].includes(acc.id)
  );
  const hasExistingAccounts = userSavedAccounts.length > 0;

  // View state: 'onboarding' (Welcome screen), 'register' (Sign Up), 'login' (Welcome Back)
  const [view, setView] = useState<'onboarding' | 'login' | 'register'>(
    () => initialView || (hasExistingAccounts ? 'login' : 'onboarding')
  );

  // Register form state
  const [selectedTrade, setSelectedTrade] = useState<TradeCategory>('construction');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Login form state
  const [authRole, setAuthRole] = useState<'owner' | 'supervisor'>('owner');
  const [loginPhone, setLoginPhone] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);

  // Register password toggles
  const [showRegisterPassword, setShowRegisterPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  // Forgot PIN / Password Reset Modal
  const [isForgotModalOpen, setIsForgotModalOpen] = useState(false);
  const [resetPhone, setResetPhone] = useState('');
  const [currentPin, setCurrentPin] = useState('');
  const [showCurrentPin, setShowCurrentPin] = useState(false);
  const [newPin, setNewPin] = useState('');
  const [confirmNewPin, setConfirmNewPin] = useState('');
  const [resetSuccess, setResetSuccess] = useState('');
  const [resetError, setResetError] = useState('');
  const [showNewPin, setShowNewPin] = useState(false);
  const [isResetting, setIsResetting] = useState(false);

  // Security Limitation Notice Modal for Restored / Uncredentialed Accounts
  const [isUncredentialedModalOpen, setIsUncredentialedModalOpen] = useState(false);
  const [uncredentialedAccount, setUncredentialedAccount] = useState<ContractorAccount | null>(null);

  // Rate Limiting (Defense in Depth)
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockoutTimer, setLockoutTimer] = useState(0);

  useEffect(() => {
    let interval: ReturnType<typeof setInterval> | null = null;
    if (lockoutTimer > 0) {
      interval = setInterval(() => {
        setLockoutTimer((prev) => {
          if (prev <= 1) {
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [lockoutTimer]);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !phone.trim()) {
      setErrorMsg(
        language === 'hi'
          ? 'कृपया अपना नाम और मोबाइल नंबर दर्ज करें'
          : 'Please enter your full name and mobile number'
      );
      return;
    }

    const cleanPhone = phone.trim().replace(/\D/g, '');
    if (cleanPhone.length !== 10) {
      setErrorMsg(
        language === 'hi'
          ? 'मोबाइल नंबर ठीक 10 अंकों का होना चाहिए'
          : 'Mobile phone number must be exactly 10 digits'
      );
      return;
    }

    if (!password.trim()) {
      setErrorMsg(
        language === 'hi'
          ? 'कृपया 4 अंकों का सुरक्षा पिन / पासवर्ड दर्ज करें'
          : 'Please enter a 4-digit security PIN / password'
      );
      return;
    }

    if (password.trim().length < 4) {
      setErrorMsg(
        language === 'hi'
          ? 'सुरक्षा पिन कम से कम 4 अंकों का होना चाहिए'
          : 'Security PIN must be at least 4 digits'
      );
      return;
    }

    if (password.trim() !== confirmPassword.trim()) {
      setErrorMsg(
        language === 'hi'
          ? 'दोनों पासवर्ड / पिन मेल नहीं खा रहे हैं'
          : 'Passwords do not match. Please re-enter.'
      );
      return;
    }

    setIsSubmitting(true);
    setErrorMsg('');
    try {
      const existing = await db.account.where('phone').equals(cleanPhone).first();
      if (existing) {
        setErrorMsg(
          language === 'hi'
            ? 'इस नंबर से खाता पहले से मौजूद है। कृपया साइन इन करें।'
            : 'An account with this phone number already exists. Please sign in.'
        );
        setIsSubmitting(false);
        return;
      }

      // SEC-DEF-001: Hash credentials using PBKDF2 with unique salt
      const hashedPin = await hashCredential(password.trim());

      let cloudUserId: string | undefined;
      let cloudEmail: string | undefined;
      let orgId: string | undefined;
      let orgName: string | undefined;

      const signupRes = await apiOwnerSignup({
        companyName: companyName.trim() || `${name.trim()} Construction`,
        name: name.trim(),
        email: `${cleanPhone}@sitesaathi.local`,
        phone: cleanPhone,
        password: password.trim(),
      });

      if (signupRes.data?.user && signupRes.data?.organization) {
        cloudUserId = signupRes.data.user.id;
        cloudEmail = signupRes.data.user.email;
        orgId = signupRes.data.organization.id;
        orgName = signupRes.data.organization.name;
      } else if (signupRes.statusCode && signupRes.statusCode >= 400 && signupRes.statusCode < 500) {
        // Explicit server rejection (e.g. phone already exists in Turso or validation error)
        setErrorMsg(
          signupRes.error ||
            (language === 'hi'
              ? 'यह खाता पहले से पंजीकृत है या विवरण अमान्य हैं।'
              : 'Account already exists in cloud or input validation failed.')
        );
        setIsSubmitting(false);
        return;
      }

      const newAccount: ContractorAccount = {
        id: cloudUserId || `contractor-${Date.now()}`,
        name: name.trim(),
        phone: cleanPhone,
        email: cloudEmail,
        password: hashedPin,
        pinLock: hashedPin,
        isPinLockEnabled: true,
        companyName: companyName.trim() || orgName || undefined,
        organizationName: orgName,
        trade: selectedTrade,
        role: 'owner',
        organizationId: orgId,
        language,
        themeMode: 'light',
        tutorialCompleted: false,
        createdAt: new Date().toISOString(),
      };

      await db.account.put(newAccount);
      localStorage.setItem('sitesaathi_active_user_id', newAccount.id);

      if (orgId) {
        await syncSitesFromServer(newAccount.id, 'owner').catch(() => {});
      }

      setTrade(selectedTrade);
      onAuthenticated(newAccount, true);
    } catch (err) {
      console.error('Registration failed:', err);
      setErrorMsg(
        language === 'hi'
          ? 'खाता बनाने में त्रुटि हुई। पुनः प्रयास करें।'
          : 'Failed to create account. Please try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const recordFailedLoginAttempt = (fallbackMsg: string) => {
    const nextFailed = failedAttempts + 1;
    setFailedAttempts(nextFailed);
    if (nextFailed >= 5) {
      setLockoutTimer(30);
      setErrorMsg(
        language === 'hi'
          ? '5 बार गलत पिन! सुरक्षा कारणों से 30 सेकंड के लिए प्रतीक्षा करें।'
          : '5 incorrect attempts! Please wait 30 seconds before retrying.'
      );
    } else {
      setErrorMsg(`${fallbackMsg} (${5 - nextFailed} ${language === 'hi' ? 'प्रयास शेष' : 'attempts remaining'})`);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (lockoutTimer > 0) return;

    if (!loginPhone.trim()) {
      setErrorMsg(
        language === 'hi' ? 'कृपया अपना मोबाइल नंबर दर्ज करें' : 'Please enter your phone number'
      );
      return;
    }

    setErrorMsg('');
    const cleanPhone = loginPhone.trim().replace(/\D/g, '');

    // ------------------------------------------------------------------
    // Supervisor Authentication (Turso Cloud first, Offline PBKDF2 fallback)
    // ------------------------------------------------------------------
    if (authRole === 'supervisor') {
      if (loginPassword.trim().length !== 4) {
        setErrorMsg(
          language === 'hi'
            ? 'सुपरवाइज़र पिन ठीक 4 अंकों का होना चाहिए'
            : 'Supervisor PIN must be exactly 4 digits'
        );
        return;
      }

      setIsSubmitting(true);
      try {
        // 1. Attempt online Turso API login
        const onlineRes = await apiSupervisorLogin(cleanPhone, loginPassword.trim());
        if (onlineRes.data?.user) {
          const user = onlineRes.data.user;
          const hashedPin = await hashCredential(loginPassword.trim());
          const existing = await db.account.get(user.id);

          const supervisorAccount: ContractorAccount = {
            id: user.id,
            name: user.name,
            phone: cleanPhone,
            role: 'supervisor',
            organizationId: user.organizationId,
            organizationName: user.organizationName || existing?.organizationName,
            assignedSiteIds: user.assignedSiteIds || [],
            password: hashedPin,
            pinLock: hashedPin,
            isPinLockEnabled: true,
            trade: existing?.trade || 'construction',
            language: (user.language as any) || existing?.language || language,
            themeMode: 'light',
            tutorialCompleted: true,
            createdAt: existing?.createdAt || new Date().toISOString(),
          };

          await db.account.put(supervisorAccount);
          localStorage.setItem('sitesaathi_active_user_id', supervisorAccount.id);
          await syncSitesFromServer(supervisorAccount.id, 'supervisor').catch(() => {});
          setFailedAttempts(0);
          setTrade(supervisorAccount.trade);
          setLanguage(supervisorAccount.language);
          onAuthenticated(supervisorAccount, false);
          return;
        }

        // If server explicitly rejected credentials / deactivated account, do NOT fall back to local cache
        if (onlineRes.statusCode && onlineRes.statusCode >= 400 && onlineRes.statusCode < 500) {
          if (onlineRes.statusCode === 401) {
            recordFailedLoginAttempt(
              onlineRes.error ||
                (language === 'hi' ? 'फ़ोन नंबर या 4-अंकों का पिन गलत है' : 'Invalid supervisor phone or PIN')
            );
          } else {
            setErrorMsg(onlineRes.error || 'Access denied.');
          }
          return;
        }

        // 2. Offline fallback: Check local Dexie database for previously cached supervisor
        const allAccounts = await db.account.toArray();
        const matched = allAccounts.find(
          (a) => a.phone.replace(/\D/g, '').slice(-10) === cleanPhone.slice(-10) && a.role === 'supervisor'
        );

        if (matched && (matched.password || matched.pinLock)) {
          const targetCred = matched.password || matched.pinLock || '';
          const verifyRes = await verifyCredential(loginPassword.trim(), targetCred);
          if (verifyRes.isValid) {
            setFailedAttempts(0);
            localStorage.setItem('sitesaathi_active_user_id', matched.id);
            setTrade(matched.trade);
            setLanguage(matched.language);
            onAuthenticated(matched, false);
            return;
          }
          recordFailedLoginAttempt(
            language === 'hi' ? 'गलत सुपरवाइज़र पिन दर्ज किया गया।' : 'Incorrect supervisor PIN.'
          );
          return;
        }

        setErrorMsg(
          onlineRes.error ||
            (language === 'hi'
              ? 'सुपरवाइज़र पिन अमान्य है या पहली बार लॉगिन के लिए इंटरनेट आवश्यक है।'
              : 'Invalid supervisor PIN or internet required for first-time login.')
        );
      } catch (err) {
        console.error('Supervisor login error:', err);
        setErrorMsg(
          language === 'hi'
            ? 'लॉगिन में त्रुटि हुई। कृपया जांचें कि इंटरनेट चालू है या पिन सही है।'
            : 'Login error. Please ensure internet is active or PIN is correct.'
        );
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    // ------------------------------------------------------------------
    // Owner Authentication (Online Turso API first + Offline Dexie fallback)
    // ------------------------------------------------------------------
    setIsSubmitting(true);
    try {
      if (loginPassword.trim()) {
        const onlineRes = await apiOwnerLogin(cleanPhone, loginPassword.trim());
        if (onlineRes.data?.user) {
          const user = onlineRes.data.user;
          const hashedPin = await hashCredential(loginPassword.trim());
          const allLocal = await db.account.toArray();
          const existing = allLocal.find(
            (a) => a.id === user.id || a.phone.replace(/\D/g, '').slice(-10) === cleanPhone.slice(-10)
          );

          const ownerAccount: ContractorAccount = existing
            ? {
                ...existing,
                role: 'owner',
                email: user.email || existing.email,
                organizationId: user.organizationId,
                organizationName: user.organizationName || existing.organizationName,
                companyName: existing.companyName || user.organizationName,
                name: user.name || existing.name,
                password: hashedPin,
                pinLock: existing.pinLock || hashedPin,
              }
            : {
                id: user.id,
                name: user.name,
                phone: cleanPhone,
                email: user.email,
                role: 'owner',
                organizationId: user.organizationId,
                organizationName: user.organizationName,
                companyName: user.organizationName,
                password: hashedPin,
                pinLock: hashedPin,
                isPinLockEnabled: true,
                trade: 'construction',
                language: (user.language as any) || language,
                themeMode: 'light',
                tutorialCompleted: false,
                createdAt: new Date().toISOString(),
              };

          await db.account.put(ownerAccount);
          localStorage.setItem('sitesaathi_active_user_id', ownerAccount.id);
          await syncSitesFromServer(ownerAccount.id, 'owner').catch(() => {});
          setFailedAttempts(0);
          setTrade(ownerAccount.trade);
          setLanguage(ownerAccount.language);
          onAuthenticated(ownerAccount, false);
          return;
        }

        // If backend explicitly rejected credentials (401/403), do not bypass with stale local cache
        if (onlineRes.statusCode === 401 || onlineRes.statusCode === 403) {
          if (onlineRes.statusCode === 401) {
            recordFailedLoginAttempt(
              language === 'hi' ? 'गलत मोबाइल नंबर या पासवर्ड दर्ज किया गया।' : 'Incorrect phone or password.'
            );
          } else {
            setErrorMsg(onlineRes.error || 'Account deactivated.');
          }
          return;
        }
      }

      // Offline Dexie fallback (when offline / backend unreachable)
      const allAccounts = await db.account.toArray();
      const matched = allAccounts.find(
        (a) => a.phone.replace(/\D/g, '').slice(-10) === cleanPhone.slice(-10)
      );

      if (matched) {
        if (matched.password || matched.pinLock) {
          const targetCred = matched.password || matched.pinLock || '';
          const verifyRes = await verifyCredential(loginPassword.trim(), targetCred);

          if (!verifyRes.isValid) {
            recordFailedLoginAttempt(
              language === 'hi' ? 'गलत पिन / पासवर्ड दर्ज किया गया।' : 'Incorrect PIN / password.'
            );
            return;
          }

          setFailedAttempts(0);

          // SEC-DEF-001: Seamless backward-compatible migration for legacy plaintext accounts
          if (verifyRes.isLegacy) {
            const upgradedHash = await hashCredential(loginPassword.trim());
            await db.account.update(matched.id, {
              password: upgradedHash,
              pinLock: matched.pinLock ? upgradedHash : upgradedHash,
            });
            matched.password = upgradedHash;
            matched.pinLock = upgradedHash;
          }
        } else {
          setUncredentialedAccount(matched);
          setIsUncredentialedModalOpen(true);
          return;
        }

        localStorage.setItem('sitesaathi_active_user_id', matched.id);
        setTrade(matched.trade);
        setLanguage(matched.language);
        onAuthenticated(matched, false);
      } else {
        setErrorMsg(
          language === 'hi'
            ? 'यह नंबर नहीं मिला। कृपया साइन अप करें या नंबर जांचें।'
            : 'No account found with this phone number. Please sign up.'
        );
      }
    } catch (err) {
      console.error('Owner login error:', err);
      setErrorMsg(
        language === 'hi'
          ? 'लॉगिन में समस्या आई। पुनः प्रयास करें।'
          : 'Login encountered an issue. Please try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  // SEC-DEF-002 FIX: Selecting account pre-fills phone and transitions to secure PIN challenge view
  const handleQuickAccountSelect = (acc: ContractorAccount) => {
    setLoginPhone(acc.phone.replace(/\D/g, ''));
    setLoginPassword('');
    setErrorMsg('');
    if (acc.role === 'supervisor') {
      setAuthRole('supervisor');
    } else {
      setAuthRole('owner');
    }
    if (!acc.password && !acc.pinLock) {
      // Uncredentialed restored account: NEVER auto-authenticate and NEVER allow claiming with public metadata!
      setUncredentialedAccount(acc);
      setIsUncredentialedModalOpen(true);
      return;
    }
    setView('login');
  };

  // SEC-DEF-003 FIX: Requires verifying current PIN before allowing credentials to change
  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetError('');
    setResetSuccess('');

    const clean = resetPhone.trim().replace(/\D/g, '');
    if (clean.length !== 10) {
      setResetError(
        language === 'hi'
          ? 'कृपया 10 अंकों का वैध मोबाइल नंबर दर्ज करें'
          : 'Please enter a valid 10-digit mobile phone number'
      );
      return;
    }

    if (!currentPin.trim()) {
      setResetError(
        language === 'hi'
          ? 'सुरक्षा कारणों से वर्तमान सुरक्षा पिन दर्ज करना अनिवार्य है'
          : 'Current Security PIN is required to authorize credential update'
      );
      return;
    }

    if (!newPin || newPin.length < 4) {
      setResetError(
        language === 'hi'
          ? 'नया पिन कम से कम 4 अंकों का होना चाहिए'
          : 'New PIN must be at least 4 characters'
      );
      return;
    }

    if (newPin !== confirmNewPin) {
      setResetError(
        language === 'hi'
          ? 'दोनों नए पिन मेल नहीं खा रहे हैं'
          : 'New PINs do not match'
      );
      return;
    }

    setIsResetting(true);
    try {
      const all = await db.account.toArray();
      const account = all.find((a) => a.phone.replace(/\D/g, '') === clean);
      if (!account) {
        setResetError(
          language === 'hi'
            ? 'इस मोबाइल नंबर से कोई पंजीकृत खाता नहीं मिला'
            : 'No registered account found with this mobile number'
        );
        setIsResetting(false);
        return;
      }

      // Verify current PIN against account
      const targetCred = account.password || account.pinLock || '';
      const verifyRes = await verifyCredential(currentPin.trim(), targetCred);
      if (!verifyRes.isValid) {
        setResetError(
          language === 'hi'
            ? 'वर्तमान सुरक्षा पिन अमान्य है। ऑफ़लाइन सुरक्षा नीति के अनुसार अनधिकृत रीसेट वर्जित है।'
            : 'Current PIN is invalid. Offline security policy strictly prohibits unauthorized PIN overwrite.'
        );
        setIsResetting(false);
        return;
      }

      // Hash new PIN with PBKDF2
      const hashedNewPin = await hashCredential(newPin.trim());
      await db.account.update(account.id, {
        password: hashedNewPin,
        pinLock: hashedNewPin,
      });

      setResetSuccess(
        language === 'hi'
          ? 'पिन सफलतापूर्वक बदल दिया गया है! अब आप साइन इन कर सकते हैं।'
          : 'PIN updated successfully! You can now sign in.'
      );
      setTimeout(() => {
        setIsForgotModalOpen(false);
        setLoginPhone(clean);
        setLoginPassword(newPin.trim());
        setResetPhone('');
        setCurrentPin('');
        setNewPin('');
        setConfirmNewPin('');
        setResetSuccess('');
        setResetError('');
        setIsResetting(false);
      }, 1000);
    } catch {
      setResetError(
        language === 'hi'
          ? 'पिन रीसेट करने में त्रुटि हुई।'
          : 'Failed to reset PIN. Please try again.'
      );
      setIsResetting(false);
    }
  };

  const getTradeIcon = (cat: TradeCategory) => {
    switch (cat) {
      case 'construction':
        return <HardHat className="w-4 h-4 text-blue-600" />;
      case 'plumbing':
        return <Wrench className="w-4 h-4 text-sky-600" />;
      case 'electrical':
        return <Zap className="w-4 h-4 text-amber-500" />;
      case 'painting':
        return <Paintbrush className="w-4 h-4 text-purple-600" />;
      case 'carpentry':
        return <Hammer className="w-4 h-4 text-amber-700" />;
      case 'fabrication':
        return <Shield className="w-4 h-4 text-slate-600" />;
      case 'flooring':
        return <Layers className="w-4 h-4 text-teal-600" />;
      case 'ceiling':
        return <Grid className="w-4 h-4 text-indigo-600" />;
      case 'hvac':
        return <Wind className="w-4 h-4 text-cyan-600" />;
      case 'interior':
        return <Sparkles className="w-4 h-4 text-rose-600" />;
      case 'infra':
        return <Truck className="w-4 h-4 text-slate-700" />;
      default:
        return <HardHat className="w-4 h-4 text-blue-600" />;
    }
  };

  return (
    <div className="min-h-full w-full bg-white text-slate-900 flex flex-col justify-between p-6 sm:p-8 font-sans relative overflow-x-hidden select-none">
      
      {/* Background Decorative Subtle Doodles matching reference image */}
      <div className="absolute inset-0 pointer-events-none opacity-40 overflow-hidden">
        {/* Top-right sparkle */}
        <div className="absolute top-8 right-6 text-slate-300 text-lg">✦</div>
        {/* Top-left small cross */}
        <div className="absolute top-16 left-6 text-slate-200 text-xs">✕</div>
        {/* Floating geometric circle */}
        <div className="absolute top-44 -right-4 w-16 h-16 rounded-full border border-dashed border-slate-200" />
        {/* Floating triangle doodle */}
        <div className="absolute top-36 left-4 w-5 h-5 border-l-2 border-b-2 border-slate-200 -rotate-45" />
        {/* Bottom sparkle */}
        <div className="absolute bottom-12 left-8 text-slate-300 text-base">✧</div>
        <div className="absolute bottom-28 right-8 text-slate-200 text-xs">✕</div>
      </div>

      {/* TOP BAR: Brand + Language Switcher */}
      <div className="w-full flex items-center justify-between z-10 pt-1 pb-4">
        {view === 'onboarding' ? (
          <div className="w-9" />
        ) : (
          /* Show back button only when returning to welcome as a new user, or going from register back to login */
          (!hasExistingAccounts || view === 'register') ? (
            <button
              type="button"
              onClick={() => {
                setErrorMsg('');
                if (view === 'register' && hasExistingAccounts) {
                  setView('login');
                } else {
                  setView('onboarding');
                }
              }}
              className="w-9 h-9 rounded-full flex items-center justify-center text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors"
              title={view === 'register' && hasExistingAccounts ? 'Back to login' : 'Back to start'}
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
          ) : (
            <div className="w-9" />
          )
        )}

        {/* Center Brand Name with SiteSaathi Logo */}
        <div className="flex items-center gap-2">
          <div className="w-6 h-6">
            <SiteSaathiLogo size="sm" />
          </div>
          <span className="font-extrabold text-base tracking-tight font-heading">
            <span className="text-[#0F2744]">Site</span>
            <span className="text-[#0D9488]">Saathi</span>
          </span>
        </div>

        {/* Language Switch Pill */}
        <button
          type="button"
          onClick={() => setLanguage(language === 'hi' ? 'en' : 'hi')}
          className="px-2.5 py-1 rounded-full text-xs font-bold text-slate-600 bg-slate-100/90 hover:bg-slate-200/80 border border-slate-200/80 flex items-center gap-1 transition-all"
        >
          <Globe className="w-3 h-3 text-[#0D9488]" />
          <span>{language === 'hi' ? 'English' : 'हिंदी'}</span>
        </button>
      </div>

      {/* MAIN VIEW AREA */}
      <div className="flex-1 flex flex-col justify-center max-w-sm w-full mx-auto z-10 py-2">
        
        {/* ============================================================== */}
        {/* 1. ONBOARDING SCREEN (Exact match with Screen 2 of reference) */}
        {/* ============================================================== */}
        {view === 'onboarding' && (
          <div className="flex-1 flex flex-col justify-between animate-fade-in space-y-6">
            
            {/* Center Branded Logo & Identity Card */}
            <div className="flex-1 flex flex-col items-center justify-center py-6 space-y-4">
              <div className="w-36 h-36 sm:w-44 sm:h-44 drop-shadow-md">
                <SiteSaathiLogo size="2xl" className="w-full h-full justify-center" />
              </div>
              <div className="text-center">
                <div className="text-2xl font-black tracking-tight font-heading">
                  <span className="text-[#0F2744]">Site</span>
                  <span className="text-[#0D9488]">Saathi</span>
                </div>
                <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mt-0.5">
                  Construction Management Made Simple
                </p>
              </div>
            </div>

            {/* Headline & Description */}
            <div className="space-y-3 text-left">
              <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight leading-snug font-heading">
                {language === 'hi' ? 'साइट और लेबर का पूरा हिसाब।' : 'Discover and improve your sites.'}
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 font-normal leading-relaxed">
                {language === 'hi'
                  ? 'ठेकेदारी का खर्च, दैनिक लेबर हाजिरी, औजारों का रिकॉर्ड और क्लाइंट बिलिंग — सब कुछ 100% बिना इंटरनेट।'
                  : 'Start, track, and manage your contractor projects with ease. Daily labour muster rolls, tool registers, and client billing statements.'}
              </p>
            </div>

            {/* Bottom Actions: "Get Started" + "I Already Have An Account" */}
            <div className="pt-2 space-y-3">
              <div
                onClick={() => setView('register')}
                className="w-full pl-6 pr-2 py-2 rounded-full border border-blue-600 bg-blue-600 hover:bg-blue-700 shadow-md shadow-blue-500/25 flex items-center justify-between cursor-pointer group active:scale-[0.99] transition-all text-white"
              >
                <span className="font-bold text-sm tracking-wide">
                  {language === 'hi' ? 'शुरू करें (नया खाता)' : 'Get Started'}
                </span>
                <div className="w-10 h-10 rounded-full bg-white text-blue-600 flex items-center justify-center shadow-xs transition-all group-hover:translate-x-0.5">
                  <ArrowRight className="w-5 h-5 stroke-[2.5]" />
                </div>
              </div>

              {/* Already have an account sign-in option */}
              <div
                onClick={() => setView('login')}
                className="w-full py-3 rounded-full border border-slate-200 bg-white hover:border-slate-300 shadow-xs flex items-center justify-center cursor-pointer active:scale-[0.99] transition-all"
              >
                <span className="font-bold text-xs text-slate-700">
                  {language === 'hi' ? 'पहले से खाता है? साइन इन करें' : 'I Already Have An Account'}
                </span>
              </div>
            </div>

          </div>
        )}

        {/* ============================================================== */}
        {/* 2. SIGN IN SCREEN (Exact match with Screen 3: "Welcome Back") */}
        {/* ============================================================== */}
        {view === 'login' && (
          <div className="flex-1 flex flex-col justify-center animate-fade-in space-y-5">
            
            {/* Top Logo Mark */}
            <div className="flex justify-center -mt-2">
              <div className="w-20 h-20 p-2 rounded-2xl bg-slate-50 border border-slate-100 shadow-xs flex items-center justify-center">
                <SiteSaathiLogo size="xl" className="w-full h-full justify-center" />
              </div>
            </div>

            {/* Title & Subtitle */}
            <div className="text-center space-y-1">
              <h2 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight font-heading">
                {language === 'hi' ? 'स्वागत है!' : 'Welcome Back'}
              </h2>
              <p className="text-xs text-slate-500">
                {language === 'hi' ? 'खाता नहीं है? ' : "Don't have an account? "}
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg('');
                    setView('register');
                  }}
                  className="text-blue-600 font-bold hover:underline"
                >
                  {language === 'hi' ? 'साइन अप करें' : 'Sign up'}
                </button>
              </p>
            </div>

            {/* Segmented Role Selector: Owner vs Supervisor */}
            <div className="flex bg-slate-100 p-1 rounded-2xl border border-slate-200/80">
              <button
                type="button"
                onClick={() => {
                  setAuthRole('owner');
                  setErrorMsg('');
                }}
                className={`flex-1 py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                  authRole === 'owner'
                    ? 'bg-white text-blue-600 shadow-xs border border-slate-200/60'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <HardHat className="w-3.5 h-3.5" />
                <span>{language === 'hi' ? 'ठेकेदार / मालिक' : 'Owner'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthRole('supervisor');
                  setErrorMsg('');
                }}
                className={`flex-1 py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                  authRole === 'supervisor'
                    ? 'bg-white text-emerald-600 shadow-xs border border-slate-200/60'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Shield className="w-3.5 h-3.5" />
                <span>{language === 'hi' ? 'सुपरवाइज़र (PIN)' : 'Supervisor (PIN)'}</span>
              </button>
            </div>

            {/* Error Message */}
            {errorMsg && (
              <div className="p-3 rounded-2xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* Sign In Form */}
            <form onSubmit={handleLogin} className="space-y-3.5">
              {/* Phone Field */}
              <div className="rounded-2xl border border-slate-200 bg-white px-4 py-2 focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-100 transition-all">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  {language === 'hi' ? 'मोबाइल नंबर' : 'Phone Number'}
                </span>
                <input
                  type="tel"
                  required
                  maxLength={10}
                  value={loginPhone}
                  onChange={(e) => setLoginPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  placeholder=""
                  className="w-full text-sm font-semibold text-slate-800 placeholder-slate-300 focus:outline-none bg-transparent pt-0.5"
                />
              </div>

              {/* Password / PIN Field */}
              <div className="rounded-2xl border border-slate-200 bg-white px-4 py-2 focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-100 transition-all">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  {authRole === 'supervisor'
                    ? (language === 'hi' ? '4-अंकों का सुपरवाइज़र पिन' : '4-Digit Supervisor PIN')
                    : (language === 'hi' ? 'सुरक्षा पिन / पासवर्ड' : 'Enter Password')}
                </span>
                <div className="relative flex items-center">
                  <input
                    type={showLoginPassword ? 'text' : 'password'}
                    inputMode={authRole === 'supervisor' ? 'numeric' : undefined}
                    maxLength={authRole === 'supervisor' ? 4 : undefined}
                    value={loginPassword}
                    onChange={(e) => {
                      const val = authRole === 'supervisor'
                        ? e.target.value.replace(/\D/g, '').slice(0, 4)
                        : e.target.value;
                      setLoginPassword(val);
                    }}
                    placeholder={authRole === 'supervisor' ? '1234' : ''}
                    className="w-full text-sm font-semibold text-slate-800 placeholder-slate-300 focus:outline-none bg-transparent pt-0.5 pr-8"
                  />
                  <button
                    type="button"
                    onClick={() => setShowLoginPassword((prev) => !prev)}
                    className="absolute right-0 text-slate-400 hover:text-slate-600 p-1"
                    aria-label="Toggle password visibility"
                  >
                    {showLoginPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Sign in Button */}
              <button
                type="submit"
                disabled={lockoutTimer > 0}
                className={`w-full py-3.5 rounded-full text-sm font-bold text-white transition-all mt-1 ${
                  lockoutTimer > 0
                    ? 'bg-slate-400 cursor-not-allowed opacity-80'
                    : authRole === 'supervisor'
                    ? 'bg-emerald-600 hover:bg-emerald-700 shadow-md shadow-emerald-500/25 active:scale-[0.99]'
                    : 'bg-blue-600 hover:bg-blue-700 shadow-md shadow-blue-500/25 active:scale-[0.99]'
                }`}
              >
                {lockoutTimer > 0
                  ? language === 'hi'
                    ? `कृपया प्रतीक्षा करें (${lockoutTimer}s)`
                    : `Please wait (${lockoutTimer}s)`
                  : language === 'hi'
                  ? 'साइन इन करें'
                  : 'Sign in'}
              </button>

              {/* Forgot password link */}
              <div className="text-center pt-0.5">
                {authRole === 'supervisor' ? (
                  <p className="text-[11px] text-slate-500 font-medium">
                    {language === 'hi'
                      ? 'पिन भूल गए? अपने साइट ठेकेदार से रीसेट करवाएं।'
                      : 'Forgot PIN? Ask your contractor to reset your PIN.'}
                  </p>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setResetError('');
                      setResetSuccess('');
                      setResetPhone(loginPhone || '');
                      setNewPin('');
                      setConfirmNewPin('');
                      setIsForgotModalOpen(true);
                    }}
                    className="text-xs font-semibold text-slate-500 hover:text-blue-600 transition-colors"
                  >
                    {language === 'hi' ? 'पिन भूल गए? (Reset PIN)' : 'Forgot your password?'}
                  </button>
                )}
              </div>

              {/* User-saved Accounts Pill Cards List (Only appears if user previously registered/logged in on this device) */}
              {userSavedAccounts.length > 0 && (
                <div className="pt-2 space-y-1.5">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                    {language === 'hi' ? 'सहेजे गए खाते:' : 'Saved Accounts:'}
                  </span>
                  <div className="space-y-1 max-h-32 overflow-y-auto no-scrollbar">
                    {userSavedAccounts.map((acc) => {
                      const tradeConf = TRADE_CONFIGS[acc.trade] || TRADE_CONFIGS.construction;
                      return (
                        <div
                          key={acc.id}
                          onClick={() => handleQuickAccountSelect(acc)}
                          className="px-3 py-2 rounded-xl bg-slate-50 hover:bg-blue-50/60 border border-slate-200/80 hover:border-blue-300 flex items-center justify-between cursor-pointer transition-colors"
                        >
                          <div className="flex items-center gap-2">
                            <div className="w-6 h-6 rounded-lg bg-white flex items-center justify-center shadow-2xs">
                              {getTradeIcon(acc.trade)}
                            </div>
                            <span className="text-xs font-bold text-slate-800">{acc.name}</span>
                          </div>
                          <span className="text-[10px] font-semibold text-slate-400">
                            {language === 'hi' ? tradeConf.nameHi.split(' ')[0] : tradeConf.nameEn}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </form>

          </div>
        )}

        {/* ============================================================== */}
        {/* 3. SIGN UP SCREEN (Exact match with Screen 2: "Sign Up")      */}
        {/* ============================================================== */}
        {view === 'register' && (
          <div className="flex-1 flex flex-col justify-center animate-fade-in space-y-4">
            
            {/* Title & Subtitle */}
            <div className="text-left space-y-1">
              <h2 className="text-3xl font-black text-slate-900 tracking-tight font-heading">
                {language === 'hi' ? 'साइन अप' : 'Sign Up'}
              </h2>
              <p className="text-xs text-slate-500">
                {language === 'hi' ? 'पहले से खाता है? ' : 'Already have an account? '}
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg('');
                    setView('login');
                  }}
                  className="text-blue-600 font-bold hover:underline"
                >
                  {language === 'hi' ? 'साइन इन' : 'Sign in'}
                </button>
              </p>
            </div>

            {/* Error Message */}
            {errorMsg && (
              <div className="p-3 rounded-2xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* Registration Form */}
            <form onSubmit={handleRegister} className="space-y-3">
              
              {/* Full Name */}
              <div className="rounded-2xl border border-slate-200 bg-white px-4 py-2 focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-100 transition-all">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  {language === 'hi' ? 'ठेकेदार का नाम *' : 'Full Name *'}
                </span>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder=""
                  className="w-full text-sm font-semibold text-slate-800 placeholder-slate-300 focus:outline-none bg-transparent pt-0.5"
                />
              </div>

              {/* Mobile Phone Number */}
              <div className="rounded-2xl border border-slate-200 bg-white px-4 py-2 focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-100 transition-all">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  {language === 'hi' ? 'मोबाइल नंबर (10 अंक) *' : 'Mobile Phone Number *'}
                </span>
                <input
                  type="tel"
                  required
                  maxLength={10}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  placeholder=""
                  className="w-full text-sm font-semibold text-slate-800 placeholder-slate-300 focus:outline-none bg-transparent pt-0.5"
                />
              </div>

              {/* Trade / Profession Selector */}
              <div className="rounded-2xl border border-slate-200 bg-white px-4 py-2 focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-100 transition-all relative">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  {language === 'hi' ? 'मुख्य कार्य (ट्रेड) *' : 'Trade Category *'}
                </span>
                <div className="flex items-center justify-between pt-0.5">
                  <select
                    value={selectedTrade}
                    onChange={(e) => setSelectedTrade(e.target.value as TradeCategory)}
                    className="w-full text-sm font-semibold text-slate-800 bg-transparent focus:outline-none appearance-none cursor-pointer pr-6"
                  >
                    {ALL_TRADE_KEYS.map((cat) => {
                      const conf = TRADE_CONFIGS[cat] || TRADE_CONFIGS.construction;
                      return (
                        <option key={cat} value={cat}>
                          {language === 'hi' ? conf.nameHi : conf.nameEn}
                        </option>
                      );
                    })}
                  </select>
                  <ChevronDown className="w-4 h-4 text-slate-400 pointer-events-none absolute right-4 top-5" />
                </div>
              </div>

              {/* Business Name */}
              <div className="rounded-2xl border border-slate-200 bg-white px-4 py-2 focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-100 transition-all">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  {language === 'hi' ? 'दुकान / फर्म का नाम' : 'Business Name'}
                </span>
                <input
                  type="text"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder=""
                  className="w-full text-sm font-semibold text-slate-800 placeholder-slate-300 focus:outline-none bg-transparent pt-0.5"
                />
              </div>

              {/* Password / PIN */}
              <div className="rounded-2xl border border-slate-200 bg-white px-4 py-2 focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-100 transition-all">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  {language === 'hi' ? 'सुरक्षा पिन / पासवर्ड बनाएं (4+ अंक) *' : 'Create Password (4+ digits) *'}
                </span>
                <div className="relative flex items-center">
                  <input
                    type={showRegisterPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder=""
                    className="w-full text-sm font-semibold text-slate-800 placeholder-slate-300 focus:outline-none bg-transparent pt-0.5 pr-8"
                  />
                  <button
                    type="button"
                    onClick={() => setShowRegisterPassword((prev) => !prev)}
                    className="absolute right-0 text-slate-400 hover:text-slate-600 p-1"
                    aria-label="Toggle password visibility"
                  >
                    {showRegisterPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Re-enter Password */}
              <div className="rounded-2xl border border-slate-200 bg-white px-4 py-2 focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-100 transition-all">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  {language === 'hi' ? 'पुनः पासवर्ड / पिन दर्ज करें *' : 'Re-enter Password *'}
                </span>
                <div className="relative flex items-center">
                  <input
                    type={showConfirmPassword ? 'text' : 'password'}
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder=""
                    className="w-full text-sm font-semibold text-slate-800 placeholder-slate-300 focus:outline-none bg-transparent pt-0.5 pr-8"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword((prev) => !prev)}
                    className="absolute right-0 text-slate-400 hover:text-slate-600 p-1"
                    aria-label="Toggle password visibility"
                  >
                    {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Register Button */}
              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-3.5 rounded-full text-sm font-bold text-white bg-blue-600 hover:bg-blue-700 shadow-md shadow-blue-500/25 active:scale-[0.99] transition-all mt-1"
              >
                {isSubmitting
                  ? (language === 'hi' ? 'खाता बन रहा है...' : 'Registering...')
                  : (language === 'hi' ? 'पंजीकरण करें (Register)' : 'Register')}
              </button>

            </form>

          </div>
        )}

      </div>

      {/* ============================================================== */}
      {/* SECURE PIN / PASSWORD RESET DIALOG                              */}
      {/* ============================================================== */}
      {isForgotModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-fade-in">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200/80 w-full max-w-sm overflow-hidden animate-scale-up">
            
            {/* Header */}
            <div className="p-5 pb-3 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center">
                  <KeyRound className="w-4 h-4" />
                </div>
                <h3 className="text-sm font-bold text-slate-800 font-heading">
                  {language === 'hi' ? 'पिन / पासवर्ड रीसेट करें' : 'Reset PIN / Password'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!isResetting) {
                    setIsForgotModalOpen(false);
                    setResetError('');
                    setResetSuccess('');
                  }
                }}
                disabled={isResetting}
                className="w-7 h-7 rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-400 hover:text-slate-600 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5 pt-4">
              <p className="text-xs text-slate-500 mb-4 leading-relaxed">
                {language === 'hi'
                  ? 'ऑफ़लाइन सुरक्षा नीति: अनधिकृत बदलाव रोकने के लिए अपने मोबाइल नंबर के साथ वर्तमान सुरक्षा पिन दर्ज करें।'
                  : 'Offline Security Policy: To prevent unauthorized credential changes, enter your mobile number and verify your current PIN.'}
              </p>

              {resetError && (
                <div className="mb-3.5 p-3 rounded-2xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />
                  <span>{resetError}</span>
                </div>
              )}

              {resetSuccess && (
                <div className="mb-3.5 p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-700 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
                  <span>{resetSuccess}</span>
                </div>
              )}

              <form onSubmit={handleResetPassword} className="space-y-3">
                {/* Registered Phone */}
                <div className="rounded-2xl border border-slate-200 bg-white px-3.5 py-2 focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-100 transition-all">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    {language === 'hi' ? 'पंजीकृत मोबाइल नंबर' : 'Registered Mobile Number'}
                  </span>
                  <input
                    type="tel"
                    required
                    maxLength={10}
                    value={resetPhone}
                    onChange={(e) => setResetPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                    placeholder=""
                    className="w-full text-xs font-semibold text-slate-800 placeholder-slate-300 focus:outline-none bg-transparent pt-0.5"
                  />
                </div>

                {/* Current PIN Field */}
                <div className="rounded-2xl border border-slate-200 bg-white px-3.5 py-2 focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-100 transition-all">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    {language === 'hi' ? 'वर्तमान सुरक्षा पिन (सत्यापन)' : 'Current Security PIN (Required)'}
                  </span>
                  <div className="relative flex items-center">
                    <input
                      type={showCurrentPin ? 'text' : 'password'}
                      required
                      value={currentPin}
                      onChange={(e) => setCurrentPin(e.target.value)}
                      placeholder=""
                      className="w-full text-xs font-semibold text-slate-800 placeholder-slate-300 focus:outline-none bg-transparent pt-0.5 pr-8"
                    />
                    <button
                      type="button"
                      onClick={() => setShowCurrentPin((prev) => !prev)}
                      className="absolute right-0 text-slate-400 hover:text-slate-600 p-1"
                      aria-label="Toggle current PIN visibility"
                    >
                      {showCurrentPin ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                {/* New PIN */}
                <div className="rounded-2xl border border-slate-200 bg-white px-3.5 py-2 focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-100 transition-all">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    {language === 'hi' ? 'नया सुरक्षा पिन (कम से कम 4 अंक)' : 'New Security PIN (min 4 digits)'}
                  </span>
                  <div className="relative flex items-center">
                    <input
                      type={showNewPin ? 'text' : 'password'}
                      required
                      value={newPin}
                      onChange={(e) => setNewPin(e.target.value)}
                      placeholder=""
                      className="w-full text-xs font-semibold text-slate-800 placeholder-slate-300 focus:outline-none bg-transparent pt-0.5 pr-8"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPin((prev) => !prev)}
                      className="absolute right-0 text-slate-400 hover:text-slate-600 p-1"
                      aria-label="Toggle new PIN visibility"
                    >
                      {showNewPin ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                {/* Confirm New PIN */}
                <div className="rounded-2xl border border-slate-200 bg-white px-3.5 py-2 focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-100 transition-all">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    {language === 'hi' ? 'नए पिन की पुष्टि करें' : 'Confirm New PIN'}
                  </span>
                  <input
                    type={showNewPin ? 'text' : 'password'}
                    required
                    value={confirmNewPin}
                    onChange={(e) => setConfirmNewPin(e.target.value)}
                    placeholder=""
                    className="w-full text-xs font-semibold text-slate-800 placeholder-slate-300 focus:outline-none bg-transparent pt-0.5"
                  />
                </div>

                {/* Actions */}
                <div className="flex items-center gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setIsForgotModalOpen(false)}
                    disabled={isResetting}
                    className="flex-1 py-2.5 rounded-full border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 transition-colors"
                  >
                    {language === 'hi' ? 'रद्द करें' : 'Cancel'}
                  </button>
                  <button
                    type="submit"
                    disabled={isResetting}
                    className="flex-1 py-2.5 rounded-full bg-blue-600 hover:bg-blue-700 text-xs font-bold text-white shadow-md shadow-blue-500/25 active:scale-[0.99] transition-all flex items-center justify-center gap-1.5"
                  >
                    {isResetting ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>{language === 'hi' ? 'अपडेट हो रहा है...' : 'Resetting...'}</span>
                      </>
                    ) : (
                      <span>{language === 'hi' ? 'पिन बदलें' : 'Update PIN'}</span>
                    )}
                  </button>
                </div>
              </form>
            </div>

          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* UNCREDENTIALED ACCOUNT RECOVERY LIMITATION NOTICE DIALOG         */}
      {/* ============================================================== */}
      {isUncredentialedModalOpen && uncredentialedAccount && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-fade-in">
          <div className="bg-white rounded-3xl shadow-2xl border border-amber-200/80 w-full max-w-sm overflow-hidden animate-scale-up">
            
            {/* Header */}
            <div className="p-5 pb-3 border-b border-amber-100 bg-amber-50/50 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center">
                  <ShieldAlert className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-800 font-heading">
                    {language === 'hi' ? 'खाता पुनर्प्राप्ति आवश्यक' : 'Account Recovery Required'}
                  </h3>
                  <span className="text-[10px] font-semibold text-amber-700 block">
                    {language === 'hi' ? 'सुरक्षा सीमा सूचना' : 'Security Limitation Notice'}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsUncredentialedModalOpen(false);
                  setUncredentialedAccount(null);
                }}
                className="w-7 h-7 rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-400 hover:text-slate-600 transition-colors"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5 pt-4 space-y-3.5">
              {/* Account Identifier Card */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50/80 px-4 py-2.5">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  {language === 'hi' ? 'पुनर्स्थापित खाता' : 'Restored Account'}
                </span>
                <span className="block text-xs font-bold text-slate-800 pt-0.5">
                  {uncredentialedAccount.name}
                </span>
                <span className="block text-[11px] font-mono text-slate-500">
                  +91 {uncredentialedAccount.phone}
                </span>
              </div>

              {/* Security Risk Limitation Banner */}
              <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900 leading-relaxed">
                <div className="font-bold flex items-center gap-1.5 text-amber-800 mb-1">
                  <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
                  <span>{language === 'hi' ? 'क्रेडेंशियल अनुपलब्ध' : 'No Security Credentials'}</span>
                </div>
                <p className="text-[11px] text-amber-800/90 leading-normal">
                  {language === 'hi'
                    ? 'यह खाता एक गैर-एन्क्रिप्टेड बैकअप फ़ाइल से पुनर्स्थापित किया गया है जिसमें कोई पासवर्ड या पिन नहीं है। चूंकि ठेकेदार का नाम और फोन नंबर सार्वजनिक जानकारी हैं, इसलिए उन्हें दर्ज करने से वास्तविक स्वामित्व साबित नहीं होता। सुरक्षा कारणों से, अनधिकृत पहुंच रोकने के लिए यह खाता केवल नाम या फोन से अनलॉक नहीं किया जा सकता।'
                    : 'This account was restored from an unencrypted data file lacking cryptographic credentials. Because contractor names and phone numbers are public knowledge, entering them does not prove account ownership. For data safety, this account cannot be claimed using public details.'}
                </p>
              </div>

              {/* Secure Recovery Guidance */}
              <div className="rounded-2xl border border-slate-200 bg-white p-3 space-y-2">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  {language === 'hi' ? 'सुरक्षित पुनर्प्राप्ति के विकल्प:' : 'Secure Recovery Options:'}
                </span>
                <div className="text-[11px] text-slate-600 space-y-1.5 leading-normal">
                  <div className="flex items-start gap-1.5">
                    <span className="font-bold text-blue-600">1.</span>
                    <span>
                      {language === 'hi'
                        ? 'एन्क्रिप्टेड बैकअप: यदि आपके पास गुप्त पासफ़्रेज़ वाला एन्क्रिप्टेड बैकअप (.json) है, तो उसे पुनर्स्थापित करें। इसमें आपके मूल क्रेडेंशियल सुरक्षित रहते हैं।'
                        : 'Encrypted Backup: If you have a passphrase-protected encrypted backup (.json), restore it using your secret passphrase to preserve credentials.'}
                    </span>
                  </div>
                  <div className="flex items-start gap-1.5">
                    <span className="font-bold text-blue-600">2.</span>
                    <span>
                      {language === 'hi'
                        ? 'नया खाता: यदि आप इस डिवाइस पर नया काम शुरू कर रहे हैं, तो एक निजी पिन के साथ नया खाता पंजीकृत करें।'
                        : 'New Account: If you do not have an encrypted backup, create a new verified account with a private PIN on this device.'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Actions */}
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setIsUncredentialedModalOpen(false);
                    setUncredentialedAccount(null);
                  }}
                  className="flex-1 py-2.5 rounded-full border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 transition-colors"
                >
                  {language === 'hi' ? 'बंद करें' : 'Close'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsUncredentialedModalOpen(false);
                    setUncredentialedAccount(null);
                    setView('register');
                  }}
                  className="flex-1 py-2.5 rounded-full bg-blue-600 hover:bg-blue-700 text-xs font-bold text-white shadow-md shadow-blue-500/25 active:scale-[0.99] transition-all flex items-center justify-center gap-1.5"
                >
                  <span>{language === 'hi' ? 'नया खाता बनाएं' : 'Register New'}</span>
                </button>
              </div>

            </div>

          </div>
        </div>
      )}

    </div>
  );
};
