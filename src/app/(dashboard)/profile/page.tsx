'use client';

import { useState, useEffect } from 'react';
import { useSession } from 'next-auth/react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Loader2, Edit2, Check, X } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import Link from 'next/link';

function normalizeRole(role: string | undefined): 'SUPER_ADMIN' | 'ADMIN' | 'FINANCE_ADMIN' | 'MEMBER' {
  const normalized = String(role ?? '')
    .trim()
    .toUpperCase()
    .replace('-', '_');
  if (normalized === 'SUPER_ADMIN') return 'SUPER_ADMIN';
  if (normalized === 'ADMIN') return 'ADMIN';
  if (normalized === 'FINANCE_ADMIN') return 'FINANCE_ADMIN';
  return 'MEMBER';
}

export default function ProfilePage() {
  const { data: session } = useSession();
  const { toast } = useToast();
  const role = normalizeRole(session?.user?.role);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [profile, setProfile] = useState<{
    memberId: string;
    nameEnglish: string;
    nameBangla: string;
    email: string;
    mobile: string;
    role: string;
  } | null>(null);

  const [isEditing, setIsEditing] = useState(false);
  const [editForm, setEditForm] = useState({
    nameEnglish: '',
    nameBangla: '',
    email: '',
    mobile: '',
  });

  const loadProfile = async () => {
    try {
      const res = await fetch('/api/me/profile');
      const data = await res.json();
      if (data.success) {
        setProfile(data.data);
        setEditForm({
          nameEnglish: data.data.nameEnglish || '',
          nameBangla: data.data.nameBangla || '',
          email: data.data.email || '',
          mobile: data.data.mobile || '',
        });
      }
    } catch {
      toast({ title: 'Failed to fetch profile', variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (session) {
      loadProfile();
    }
  }, [session]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await fetch('/api/me/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editForm),
      });
      const data = await res.json();
      if (data.success) {
        toast({ title: 'Profile updated successfully' });
        setProfile((prev) => prev ? { ...prev, ...data.data } : null);
        setIsEditing(false);
      } else {
        toast({ title: data.error || 'Failed to update profile', variant: 'destructive' });
      }
    } catch {
      toast({ title: 'Failed to update profile', variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex h-48 items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Profile</h1>
        <p className="text-muted-foreground">Account details and personal information</p>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>Account Details</CardTitle>
          {!isEditing ? (
            <Button variant="outline" size="sm" onClick={() => setIsEditing(true)}>
              <Edit2 className="w-4 h-4 mr-2" />
              Edit Profile
            </Button>
          ) : (
            <div className="flex items-center gap-2">
              <Button variant="ghost" size="sm" onClick={() => {
                setIsEditing(false);
                setEditForm({
                  nameEnglish: profile?.nameEnglish || '',
                  nameBangla: profile?.nameBangla || '',
                  email: profile?.email || '',
                  mobile: profile?.mobile || '',
                });
              }}>
                <X className="w-4 h-4 mr-2" />
                Cancel
              </Button>
              <Button size="sm" onClick={handleSave} disabled={saving}>
                {saving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Check className="w-4 h-4 mr-2" />}
                Save
              </Button>
            </div>
          )}
        </CardHeader>
        <CardContent className="space-y-6">
          {isEditing ? (
            <div className="space-y-4">
              <div className="grid gap-2">
                <Label>Full Name (English)</Label>
                <Input
                  value={editForm.nameEnglish}
                  onChange={(e) => setEditForm(p => ({ ...p, nameEnglish: e.target.value }))}
                />
              </div>
              <div className="grid gap-2">
                <Label>নাম (বাংলা)</Label>
                <Input
                  value={editForm.nameBangla}
                  onChange={(e) => setEditForm(p => ({ ...p, nameBangla: e.target.value }))}
                  placeholder="নাম বাংলায়"
                />
              </div>
              <div className="grid gap-2">
                <Label>Email</Label>
                <Input
                  type="email"
                  value={editForm.email}
                  onChange={(e) => setEditForm(p => ({ ...p, email: e.target.value }))}
                />
              </div>
              <div className="grid gap-2">
                <Label>Phone Number</Label>
                <Input
                  type="tel"
                  value={editForm.mobile}
                  onChange={(e) => setEditForm(p => ({ ...p, mobile: e.target.value }))}
                />
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between py-2 border-b">
                <span className="text-sm font-medium text-muted-foreground">Name (English)</span>
                <span className="font-medium text-right">{profile?.nameEnglish || '-'}</span>
              </div>
              <div className="flex items-center justify-between py-2 border-b">
                <span className="text-sm font-medium text-muted-foreground">নাম (বাংলা)</span>
                <span className="font-medium text-right">{profile?.nameBangla || '-'}</span>
              </div>
              <div className="flex items-center justify-between py-2 border-b">
                <span className="text-sm font-medium text-muted-foreground">Login / Email</span>
                <span className="font-medium text-right">{profile?.email || '-'}</span>
              </div>
              <div className="flex items-center justify-between py-2 border-b">
                <span className="text-sm font-medium text-muted-foreground">Phone Number</span>
                <span className="font-medium text-right">{profile?.mobile || '-'}</span>
              </div>
              <div className="flex items-center justify-between py-2 border-b">
                <span className="text-sm font-medium text-muted-foreground">Role</span>
                <Badge>{profile?.role?.replace('_', ' ') || role.replace('_', ' ')}</Badge>
              </div>
              {profile?.memberId && (
                <div className="flex items-center justify-between py-2">
                  <span className="text-sm font-medium text-muted-foreground">Member ID</span>
                  <span className="font-medium font-mono bg-muted px-2 py-0.5 rounded">{profile.memberId}</span>
                </div>
              )}
            </div>
          )}

          <div className="pt-6 mt-6 border-t">
            <h3 className="text-sm font-semibold mb-3">Security</h3>
            <Link href="/dashboard/change-password">
              <Button variant="secondary">Change Password</Button>
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
