import { Suspense } from 'react';
import { AuthModal } from '@/components/AuthModal';

export default function SignupPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#FFF8F1]" />}>
      <AuthModal mode="signup" />
    </Suspense>
  );
}
