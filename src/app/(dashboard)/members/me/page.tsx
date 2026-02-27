import { redirect } from 'next/navigation';

export default function MembersMeRedirectPage() {
  redirect('/profile');
}
