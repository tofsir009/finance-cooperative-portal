'use client';

import { useState, useEffect } from 'react';
import { useSession } from 'next-auth/react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Settings, Users, Shield, Loader2, Key, Eye, EyeOff } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';

interface Member {
  id: string;
  memberId: string;
  nameEnglish: string;
  email: string;
  role: string;
  status: string;
}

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

export default function AdminPage() {
  const { data: session } = useSession();
  const role = normalizeRole(session?.user?.role);
  const { toast } = useToast();
  const [members, setMembers] = useState<Member[]>([]);
  const [loading, setLoading] = useState(true);
  const [roleDialogOpen, setRoleDialogOpen] = useState(false);
  const [selectedMember, setSelectedMember] = useState<Member | null>(null);
  const [fineSystemEnabled, setFineSystemEnabled] = useState(false);
  const [passwordDialogOpen, setPasswordDialogOpen] = useState(false);
  const [passwordMember, setPasswordMember] = useState<Member | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);

  useEffect(() => {
    if (role !== 'SUPER_ADMIN') return;
    fetchMembers();
    fetchFineSetting();
  }, [role]);

  if (role !== 'SUPER_ADMIN') {
    return <div className="py-10 text-center text-muted-foreground">Access denied.</div>;
  }

  const fetchMembers = async () => {
    try {
      const res = await fetch('/api/members');
      const data = await res.json();
      if (data.success) setMembers(data.data);
    } catch (error) {
      console.error('Failed to fetch members:', error);
    } finally {
      setLoading(false);
    }
  };

  const fetchFineSetting = async () => {
    try {
      const res = await fetch('/api/settings/fines');
      const data = await res.json();
      if (data.success) {
        setFineSystemEnabled(Boolean(data.data?.isEnabled));
      }
    } catch (error) {
      console.error('Failed to fetch fine setting:', error);
    }
  };

  const handleFineToggle = async (enabled: boolean) => {
    const prev = fineSystemEnabled;
    setFineSystemEnabled(enabled);
    try {
      const res = await fetch('/api/settings/fines', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isEnabled: enabled }),
      });
      const data = await res.json();
      if (!data.success) {
        setFineSystemEnabled(prev);
        toast({ title: data.error || 'Failed to update fine setting', variant: 'destructive' });
      } else {
        toast({ title: enabled ? 'Fine system enabled' : 'Fine system disabled' });
      }
    } catch (error) {
      setFineSystemEnabled(prev);
      toast({ title: 'Failed to update fine setting', variant: 'destructive' });
    }
  };

  const handleRoleChange = async (memberId: string, newRole: string) => {
    try {
      const res = await fetch('/api/admin/roles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ memberId, role: newRole }),
      });
      
      const data = await res.json();
      if (data.success) {
        fetchMembers();
        toast({ title: 'Role updated successfully' });
        setRoleDialogOpen(false);
      } else {
        toast({ title: data.error || 'Failed to update role', variant: 'destructive' });
      }
    } catch (error) {
      toast({ title: 'Failed to update role', variant: 'destructive' });
    }
  };

  const handleRestrict = async (memberId: string, restrict: boolean) => {
    try {
      const res = await fetch(`/api/admin/members/${memberId}/restrict`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ restrict }),
      });
      
      const data = await res.json();
      if (data.success) {
        fetchMembers();
        toast({ title: restrict ? 'Member restricted' : 'Member unrestricted' });
      }
    } catch (error) {
      toast({ title: 'Failed to update member status', variant: 'destructive' });
    }
  };

  const handleGenerateTempPassword = async (memberId: string) => {
    try {
      const res = await fetch(`/api/admin/members/${memberId}/temp-password`, {
        method: 'POST',
      });
      
      const data = await res.json();
      if (data.success) {
        toast({ 
          title: 'Temporary password generated', 
          description: `Password: ${data.data.tempPassword}` 
        });
      }
    } catch (error) {
      toast({ title: 'Failed to generate password', variant: 'destructive' });
    }
  };

  const handleChangePassword = async () => {
    if (!passwordMember || !newPassword) return;
    setChangingPassword(true);
    try {
      const res = await fetch(`/api/admin/members/${passwordMember.id}/password`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: newPassword }),
      });
      const data = await res.json();
      if (data.success) {
        toast({ title: `Password changed for ${passwordMember.nameEnglish}` });
        setPasswordDialogOpen(false);
        setNewPassword('');
        setPasswordMember(null);
      } else {
        toast({ title: data.error || 'Failed to change password', variant: 'destructive' });
      }
    } catch {
      toast({ title: 'Failed to change password', variant: 'destructive' });
    } finally {
      setChangingPassword(false);
    }
  };

  const adminCount = members.filter((m) => m.role === 'ADMIN').length;
  const financeAdminCount = members.filter((m) => m.role === 'FINANCE_ADMIN').length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Admin Panel</h1>
        <p className="text-muted-foreground">
          Manage roles, members, and system settings
        </p>
      </div>

      {/* System Settings */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Settings className="h-5 w-5" />
            System Settings
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="font-medium">Fine System</p>
                <p className="text-sm text-muted-foreground">
                  Enable automatic fine calculation for late/missed payments
                </p>
              </div>
              <Switch
                checked={fineSystemEnabled}
                onCheckedChange={handleFineToggle}
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Role Management */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Shield className="h-5 w-5" />
            Role Management
          </CardTitle>
          <CardDescription>
            Assign or remove Admin and Finance Admin roles. 
            Limits: Admin (max 2), Finance Admin (max 1)
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="mb-4 flex gap-4">
            <Badge variant="outline">Admins: {adminCount}/2</Badge>
            <Badge variant="outline">Finance Admins: {financeAdminCount}/1</Badge>
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Member</TableHead>
                  <TableHead>Current Role</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {members.map((member) => (
                  <TableRow key={member.id}>
                    <TableCell>
                      <div>
                        <p className="font-medium">{member.nameEnglish}</p>
                        <p className="text-sm text-muted-foreground">{member.email}</p>
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant={member.role === 'MEMBER' ? 'outline' : 'default'}>
                        {member.role}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Badge variant={member.status === 'ACTIVE' ? 'default' : 'destructive'}>
                        {member.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setSelectedMember(member);
                            setRoleDialogOpen(true);
                          }}
                        >
                          Change Role
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setPasswordMember(member);
                            setNewPassword('');
                            setShowPassword(false);
                            setPasswordDialogOpen(true);
                          }}
                          title="Change Password"
                        >
                          <Key className="h-4 w-4" />
                        </Button>
                        <Button
                          variant={member.status === 'RESTRICTED' ? 'default' : 'destructive'}
                          size="sm"
                          onClick={() => handleRestrict(member.id, member.status !== 'RESTRICTED')}
                        >
                          {member.status === 'RESTRICTED' ? 'Unrestrict' : 'Restrict'}
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Change Password Dialog */}
      <Dialog open={passwordDialogOpen} onOpenChange={(open) => {
        setPasswordDialogOpen(open);
        if (!open) { setNewPassword(''); setShowPassword(false); }
      }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Change Password</DialogTitle>
            <DialogDescription>
              Set a new password for {passwordMember?.nameEnglish}. They will be required to change it on next login.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>New Password</Label>
              <div className="relative">
                <Input
                  type={showPassword ? 'text' : 'password'}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="pr-10"
                  onKeyDown={(e) => { if (e.key === 'Enter' && newPassword.length >= 6) handleChangePassword(); }}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="absolute right-0 top-0 h-full px-3"
                  onClick={() => setShowPassword((v) => !v)}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </Button>
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              Share the new password with the member securely (e.g. via WhatsApp). They must change it on next login.
            </p>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setPasswordDialogOpen(false)}>Cancel</Button>
            <Button
              onClick={handleChangePassword}
              disabled={changingPassword || newPassword.length < 6}
            >
              {changingPassword && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Change Password
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Role Change Dialog */}
      <Dialog open={roleDialogOpen} onOpenChange={setRoleDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Change Role</DialogTitle>
            <DialogDescription>
              Update role for {selectedMember?.nameEnglish}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>New Role</Label>
              <Select
                onValueChange={(v) => {
                  if (selectedMember) {
                    handleRoleChange(selectedMember.id, v);
                  }
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select role" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="MEMBER">Member</SelectItem>
                  <SelectItem value="ADMIN">Admin</SelectItem>
                  <SelectItem value="FINANCE_ADMIN">Finance Admin</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <p className="text-sm text-muted-foreground">
              Note: Role limits apply. Admin (max 2), Finance Admin (max 1)
            </p>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
