'use client';

import { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Loader2, ArrowLeft, Heart, MessageSquare, ChevronDown, ChevronUp, Pencil, Trash2, Check, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import Link from 'next/link';
import { useToast } from '@/hooks/use-toast';
import { formatDistanceToNow } from 'date-fns';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

// ─── Types ────────────────────────────────────────────────────────────────────

type ThreadComment = {
  id: string;
  body: string;
  parentId: string | null;
  createdAt: string;
  member: {
    memberId: string;
    nameEnglish: string;
  };
  likesCount: number;
  likes: { id: string }[];
  replies: ThreadComment[];
  _pending?: boolean;
};

type DiscussionDetail = {
  id: string;
  title: string;
  body: string;
  category: string;
  isClosed: boolean;
  createdAt: string;
  createdBy: {
    nameEnglish: string;
  };
  commentTree: ThreadComment[];
  commentCount: number;
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** djb2 hash → 0-360 for deterministic avatar hue */
function nameToHue(name: string): number {
  let hash = 5381;
  for (let i = 0; i < name.length; i++) {
    hash = ((hash << 5) + hash) ^ name.charCodeAt(i);
  }
  return Math.abs(hash) % 360;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
  return (parts[0].charAt(0) + parts[1].charAt(0)).toUpperCase();
}

function relativeTime(d: string): string {
  try {
    return formatDistanceToNow(new Date(d), { addSuffix: true });
  } catch {
    return '';
  }
}

/** Highlight @mention tokens with primary colour */
function renderWithMentions(text: string): React.ReactNode[] {
  return text.split(/(@\S+)/g).map((part, i) =>
    part.startsWith('@')
      ? <span key={i} className="text-primary font-semibold">{part}</span>
      : <span key={i}>{part}</span>
  );
}

/** Optimistic like toggle — flat 1-depth */
function toggleLikeInTree(
  comments: ThreadComment[],
  commentId: string,
  liked: boolean
): ThreadComment[] {
  return comments.map((c) => {
    if (c.id === commentId) {
      return {
        ...c,
        likesCount: liked ? c.likesCount + 1 : Math.max(0, c.likesCount - 1),
        likes: liked ? [{ id: 'optimistic' }] : [],
      };
    }
    return {
      ...c,
      replies: (c.replies ?? []).map((r) =>
        r.id === commentId
          ? { ...r, likesCount: liked ? r.likesCount + 1 : Math.max(0, r.likesCount - 1), likes: liked ? [{ id: 'optimistic' }] : [] }
          : r
      ),
    };
  });
}

/** Inject optimistic reply into root comment's replies — flat 1-depth */
function injectReplyInTree(
  comments: ThreadComment[],
  parentId: string,
  reply: ThreadComment
): ThreadComment[] {
  return comments.map((c) => {
    if (c.id === parentId) {
      return { ...c, replies: [...(c.replies ?? []), reply] };
    }
    return c;
  });
}

/** Remove a comment or reply — flat 1-depth */
function removeFromTree(
  comments: ThreadComment[],
  commentId: string
): ThreadComment[] {
  return comments
    .filter((c) => c.id !== commentId)
    .map((c) => ({
      ...c,
      replies: (c.replies ?? []).filter((r) => r.id !== commentId),
    }));
}

/** Replace tempId with real comment — flat 1-depth */
function replaceInTree(
  comments: ThreadComment[],
  tempId: string,
  real: ThreadComment
): ThreadComment[] {
  return comments.map((c) => {
    if (c.id === tempId) return { ...real, replies: c.replies ?? [] };
    return {
      ...c,
      replies: (c.replies ?? []).map((r) =>
        r.id === tempId ? { ...real, replies: [] } : r
      ),
    };
  });
}

/** Replace edited comment body in tree — flat 1-depth */
function updateBodyInTree(
  comments: ThreadComment[],
  commentId: string,
  newBody: string
): ThreadComment[] {
  return comments.map((c) => {
    if (c.id === commentId) return { ...c, body: newBody };
    return {
      ...c,
      replies: (c.replies ?? []).map((r) =>
        r.id === commentId ? { ...r, body: newBody } : r
      ),
    };
  });
}

// ─── CommentAvatar ─────────────────────────────────────────────────────────────

function CommentAvatar({ name }: { name: string }) {
  const hue = nameToHue(name);
  return (
    <div
      className="flex-shrink-0 h-8 w-8 rounded-full flex items-center justify-center text-white text-xs font-bold select-none"
      style={{ backgroundColor: `hsl(${hue} 55% 45%)` }}
      title={name}
    >
      {getInitials(name)}
    </div>
  );
}

// ─── ReplyEditor ───────────────────────────────────────────────────────────────

function ReplyEditor({
  value,
  onChange,
  onSubmit,
  onCancel,
  submitting,
}: {
  value: string;
  onChange: (v: string) => void;
  onSubmit: () => void;
  onCancel: () => void;
  submitting: boolean;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (el) {
      el.focus();
      setTimeout(() => {
        const len = el.value.length;
        el.setSelectionRange(len, len);
      }, 0);
    }
  }, []);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      if (value.trim() && !submitting) onSubmit();
    }
    if (e.key === 'Escape') onCancel();
  };

  return (
    <div className="mt-2 space-y-2 rounded-xl border bg-muted/30 p-3">
      <Textarea
        ref={ref}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder="Write a reply… (Ctrl+Enter to post)"
        className="min-h-[72px] resize-none text-sm"
      />
      <div className="flex items-center justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={onCancel} disabled={submitting}>
          Cancel
        </Button>
        <Button
          size="sm"
          onClick={onSubmit}
          disabled={submitting || !value.trim()}
        >
          {submitting && <Loader2 className="h-3 w-3 animate-spin mr-1.5" />}
          Post Reply
        </Button>
      </div>
    </div>
  );
}

// ─── CommentNode ───────────────────────────────────────────────────────────────

function CommentNode({
  comment,
  depth,
  closed,
  replyingTo,
  setReplyingTo,
  replyBody,
  setReplyBody,
  onPostReply,
  submittingReply,
  expandedReplies,
  setExpandedReplies,
  onLike,
  rootCommentId,
  currentUserId,
  isSuperAdminUser,
  onEditComment,
  onDeleteComment,
  editingCommentId,
  editingCommentBody,
  setEditingCommentBody,
  onSaveCommentEdit,
}: {
  comment: ThreadComment;
  depth: number;
  closed: boolean;
  replyingTo: string | null;
  setReplyingTo: (id: string | null) => void;
  replyBody: string;
  setReplyBody: (v: string) => void;
  onPostReply: (parentId: string) => void;
  submittingReply: boolean;
  expandedReplies: Record<string, boolean>;
  setExpandedReplies: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  onLike: (commentId: string, currentlyLiked: boolean) => void;
  rootCommentId: string;
  currentUserId: string;
  isSuperAdminUser: boolean;
  onEditComment: (comment: ThreadComment) => void;
  onDeleteComment: (commentId: string) => void;
  editingCommentId: string | null;
  editingCommentBody: string;
  setEditingCommentBody: (v: string) => void;
  onSaveCommentEdit: () => void;
}) {
  const hasLiked = (comment.likes?.length ?? 0) > 0;
  // For depth > 0, replying targets the root comment — editor shows there, not here
  const effectiveReplyTarget = depth === 0 ? comment.id : rootCommentId;
  const isReplying = replyingTo === effectiveReplyTarget && depth === 0;
  const replyCount = comment.replies?.length ?? 0;
  const isExpanded = expandedReplies[comment.id] ?? false;
  const isEditingThis = editingCommentId === comment.id;
  const isAuthor = comment.member.memberId === currentUserId || comment.member.memberId === '';
  const canModerate = isSuperAdminUser || isAuthor;

  const toggleExpand = () => {
    setExpandedReplies((prev) => ({ ...prev, [comment.id]: !isExpanded }));
  };

  return (
    <div className={cn('flex gap-2.5', comment._pending && 'opacity-60')}>
      {/* Avatar */}
      <div className="flex flex-col items-center gap-0">
        <CommentAvatar name={comment.member.nameEnglish} />
        {isExpanded && replyCount > 0 && (
          <div className="w-0.5 flex-1 mt-1 bg-border rounded-full" />
        )}
      </div>

      {/* Right side */}
      <div className="flex-1 min-w-0 space-y-1">
        {/* Bubble or Edit Form */}
        {isEditingThis ? (
          <div className="rounded-2xl border bg-muted/30 px-3.5 py-2.5 space-y-2">
            <Textarea
              value={editingCommentBody}
              onChange={(e) => setEditingCommentBody(e.target.value)}
              className="min-h-[72px] resize-none text-sm"
              autoFocus
            />
            <div className="flex gap-2 justify-end">
              <Button variant="ghost" size="sm" onClick={() => onEditComment({ ...comment, id: '' })}>
                <X className="h-3 w-3 mr-1" /> Cancel
              </Button>
              <Button size="sm" onClick={onSaveCommentEdit} disabled={!editingCommentBody.trim()}>
                <Check className="h-3 w-3 mr-1" /> Save
              </Button>
            </div>
          </div>
        ) : (
          <div
            className={cn(
              'rounded-2xl px-3.5 py-2.5 text-sm',
              depth === 0 ? 'bg-muted/50' : 'bg-muted/35'
            )}
          >
            <div className="flex items-baseline gap-2 mb-0.5">
              <span className="font-semibold text-sm leading-tight">
                {comment.member.nameEnglish}
              </span>
              <span className="text-xs text-muted-foreground">
                {relativeTime(comment.createdAt)}
              </span>
              {comment._pending && (
                <span className="text-xs text-muted-foreground italic">Sending…</span>
              )}
            </div>
            <p className="leading-6 whitespace-pre-wrap text-sm">{renderWithMentions(comment.body)}</p>
          </div>
        )}

        {/* Action bar */}
        {!isEditingThis && (
          <div className="flex items-center gap-4 px-1">
            {/* Like */}
            <button
              onClick={() => onLike(comment.id, hasLiked)}
              disabled={comment._pending}
              className={cn(
                'flex items-center gap-1 text-xs font-medium transition-colors hover:text-primary',
                hasLiked ? 'text-primary' : 'text-muted-foreground'
              )}
            >
              <Heart
                className={cn(
                  'h-3.5 w-3.5 transition-transform active:scale-125',
                  hasLiked && 'fill-current'
                )}
              />
              {comment.likesCount > 0 && <span>{comment.likesCount}</span>}
              <span className="sr-only">Like</span>
            </button>

            {/* Reply */}
            {!closed && (
              <button
                onClick={() => {
                  const isCurrentlyReplying = replyingTo === effectiveReplyTarget;
                  if (isCurrentlyReplying && depth === 0) {
                    setReplyingTo(null);
                  } else {
                    setReplyingTo(effectiveReplyTarget);
                    setReplyBody(depth > 0 ? `@${comment.member.nameEnglish} ` : '');
                    setExpandedReplies((prev) => ({ ...prev, [rootCommentId]: true }));
                  }
                }}
                disabled={comment._pending}
                className="flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-primary transition-colors"
              >
                <MessageSquare className="h-3.5 w-3.5" />
                Reply
              </button>
            )}

            {/* Expand/collapse toggle for replies (root only) */}
            {depth === 0 && replyCount > 0 && (
              <button
                onClick={toggleExpand}
                className="flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-primary transition-colors"
              >
                {isExpanded ? (
                  <>
                    <ChevronUp className="h-3.5 w-3.5" />
                    Hide {replyCount} {replyCount === 1 ? 'reply' : 'replies'}
                  </>
                ) : (
                  <>
                    <ChevronDown className="h-3.5 w-3.5" />
                    View {replyCount} {replyCount === 1 ? 'reply' : 'replies'}
                  </>
                )}
              </button>
            )}

            {/* SA / author moderation buttons */}
            {canModerate && !comment._pending && (
              <>
                <button
                  onClick={() => onEditComment(comment)}
                  className="flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-primary transition-colors ml-auto"
                >
                  <Pencil className="h-3 w-3" />
                </button>
                <button
                  onClick={() => onDeleteComment(comment.id)}
                  className="flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-destructive transition-colors"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </>
            )}
          </div>
        )}

        {/* Replies section (flat — only shown for root comments) */}
        {depth === 0 && (isExpanded || isReplying) && (
          <div className="space-y-3 pt-1 pl-4 border-l">
            {isExpanded &&
              comment.replies?.map((reply) => (
                <CommentNode
                  key={reply.id}
                  comment={reply}
                  depth={1}
                  closed={closed}
                  replyingTo={replyingTo}
                  setReplyingTo={setReplyingTo}
                  replyBody={replyBody}
                  setReplyBody={setReplyBody}
                  onPostReply={onPostReply}
                  submittingReply={submittingReply}
                  expandedReplies={expandedReplies}
                  setExpandedReplies={setExpandedReplies}
                  onLike={onLike}
                  rootCommentId={comment.id}
                  currentUserId={currentUserId}
                  isSuperAdminUser={isSuperAdminUser}
                  onEditComment={onEditComment}
                  onDeleteComment={onDeleteComment}
                  editingCommentId={editingCommentId}
                  editingCommentBody={editingCommentBody}
                  setEditingCommentBody={setEditingCommentBody}
                  onSaveCommentEdit={onSaveCommentEdit}
                />
              ))}

            {/* Reply editor — always at the bottom of root's reply list */}
            {isReplying && !closed && (
              <div className="flex gap-2.5">
                <div className="flex-shrink-0 h-8 w-8" />
                <div className="flex-1">
                  <ReplyEditor
                    value={replyBody}
                    onChange={setReplyBody}
                    onSubmit={() => onPostReply(comment.id)}
                    onCancel={() => setReplyingTo(null)}
                    submitting={submittingReply}
                  />
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Page ──────────────────────────────────────────────────────────────────────

export default function DiscussionThreadPage() {
  const { id } = useParams<{ id: string }>();
  const { data: session } = useSession();
  const { toast } = useToast();
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [submittingReply, setSubmittingReply] = useState(false);
  const [discussion, setDiscussion] = useState<DiscussionDetail | null>(null);

  const [comments, setComments] = useState<ThreadComment[]>([]);
  const [commentCount, setCommentCount] = useState(0);

  const [rootCommentBody, setRootCommentBody] = useState('');

  const [replyingTo, setReplyingTo] = useState<string | null>(null);
  const [replyBody, setReplyBody] = useState('');

  const [expandedReplies, setExpandedReplies] = useState<Record<string, boolean>>({});

  const [sortOption, setSortOption] = useState<'oldest' | 'newest' | 'mostLiked'>('oldest');

  // SA / author — comment moderation
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editingCommentBody, setEditingCommentBody] = useState('');

  // SA — discussion moderation
  const [editingDiscussion, setEditingDiscussion] = useState(false);
  const [editDiscussionForm, setEditDiscussionForm] = useState({ title: '', body: '', category: '' });

  const isSuperAdmin = (session?.user as any)?.role === 'SUPER_ADMIN';
  const currentUserId = (session?.user as any)?.memberId ?? '';

  // ── Load ──────────────────────────────────────────────────────────────────

  const loadDiscussion = useCallback(async (isPolling = false) => {
    try {
      if (!isPolling) setLoading(true);
      const res = await fetch(`/api/discussions/${id}`);
      const data = await res.json();
      if (data.success) {
        setDiscussion(data.data);
        setComments(data.data.commentTree ?? []);
        setCommentCount(data.data.commentCount ?? 0);
      } else {
        if (!isPolling) toast({ title: data.error || 'Failed to load discussion', variant: 'destructive' });
      }
    } catch {
      if (!isPolling) toast({ title: 'Failed to load discussion', variant: 'destructive' });
    } finally {
      if (!isPolling) setLoading(false);
    }
  }, [id, toast]);

  useEffect(() => {
    loadDiscussion(false);
    // Real-time optimistic polling every 10 seconds silently
    const intervalId = setInterval(() => {
      loadDiscussion(true);
    }, 15000);
    return () => clearInterval(intervalId);
  }, [loadDiscussion]);

  // ── Post Root Comment ──────────────────────────────────────────────────────

  const handlePostRootComment = async () => {
    if (!rootCommentBody.trim()) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/discussions/${id}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body: rootCommentBody, parentId: null }),
      });
      const data = await res.json();
      if (data.success) {
        setRootCommentBody('');
        await loadDiscussion();
      } else {
        toast({ title: data.error || 'Failed to post comment', variant: 'destructive' });
      }
    } catch {
      toast({ title: 'Failed to post comment', variant: 'destructive' });
    } finally {
      setSubmitting(false);
    }
  };

  // ── Optimistic Reply Post ─────────────────────────────────────────────────

  const handlePostReply = useCallback(async (parentId: string) => {
    const body = replyBody.trim();
    if (!body || !session?.user) return;

    const tempId = `temp-${Date.now()}`;
    const optimisticReply: ThreadComment = {
      id: tempId,
      body,
      parentId,
      createdAt: new Date().toISOString(),
      member: {
        memberId: (session.user as any).memberId ?? '',
        nameEnglish: (session.user as any)?.nameEnglish ?? session.user.name ?? 'You',
      },
      likesCount: 0,
      likes: [],
      replies: [],
      _pending: true,
    };

    setComments((prev) => injectReplyInTree(prev, parentId, optimisticReply));
    setExpandedReplies((prev) => ({ ...prev, [parentId]: true }));
    setReplyingTo(null);
    setReplyBody('');
    setSubmittingReply(true);
    setCommentCount((prev) => prev + 1);

    try {
      const res = await fetch(`/api/discussions/${id}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body, parentId }),
      });
      const data = await res.json();
      if (data.success) {
        const realComment: ThreadComment = { ...data.data, replies: [], _pending: false };
        setComments((prev) => replaceInTree(prev, tempId, realComment));
      } else {
        setComments((prev) => removeFromTree(prev, tempId));
        setCommentCount((prev) => Math.max(0, prev - 1));
        toast({ title: data.error || 'Failed to post reply', variant: 'destructive' });
      }
    } catch {
      setComments((prev) => removeFromTree(prev, tempId));
      setCommentCount((prev) => Math.max(0, prev - 1));
      toast({ title: 'Failed to post reply', variant: 'destructive' });
    } finally {
      setSubmittingReply(false);
    }
  }, [replyBody, session, id, toast]);

  // ── Optimistic Like ────────────────────────────────────────────────────────

  const handleLike = useCallback(async (commentId: string, currentlyLiked: boolean) => {
    setComments((prev) => toggleLikeInTree(prev, commentId, !currentlyLiked));
    try {
      const res = await fetch(`/api/comments/${commentId}/like`, { method: 'POST' });
      const data = await res.json();
      if (!data.success) {
        setComments((prev) => toggleLikeInTree(prev, commentId, currentlyLiked));
        toast({ title: 'Failed to update like', variant: 'destructive' });
      }
    } catch {
      setComments((prev) => toggleLikeInTree(prev, commentId, currentlyLiked));
      toast({ title: 'Failed to update like', variant: 'destructive' });
    }
  }, [toast]);

  // ── Stop/Resume ────────────────────────────────────────────────────────────

  const handleStopToggle = async () => {
    if (!discussion) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/discussions/${id}/stop`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ close: !discussion.isClosed }),
      });
      const data = await res.json();
      if (data.success) {
        await loadDiscussion();
      } else {
        toast({ title: data.error || 'Failed to update discussion', variant: 'destructive' });
      }
    } catch {
      toast({ title: 'Failed to update discussion', variant: 'destructive' });
    } finally {
      setSubmitting(false);
    }
  };

  // ── SA: Edit Comment ───────────────────────────────────────────────────────

  const handleEditComment = useCallback((comment: ThreadComment) => {
    if (!comment.id) {
      // Cancel signal (empty id)
      setEditingCommentId(null);
      setEditingCommentBody('');
      return;
    }
    setEditingCommentId(comment.id);
    setEditingCommentBody(comment.body);
  }, []);

  const handleSaveCommentEdit = useCallback(async () => {
    if (!editingCommentId || !editingCommentBody.trim()) return;
    try {
      const res = await fetch(`/api/comments/${editingCommentId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body: editingCommentBody.trim() }),
      });
      const data = await res.json();
      if (data.success) {
        setComments((prev) => updateBodyInTree(prev, editingCommentId, editingCommentBody.trim()));
        setEditingCommentId(null);
        setEditingCommentBody('');
        toast({ title: 'Comment updated' });
      } else {
        toast({ title: data.error || 'Failed to update comment', variant: 'destructive' });
      }
    } catch {
      toast({ title: 'Failed to update comment', variant: 'destructive' });
    }
  }, [editingCommentId, editingCommentBody, toast]);

  // ── SA: Delete Comment ─────────────────────────────────────────────────────

  const handleDeleteComment = useCallback(async (commentId: string) => {
    if (!window.confirm('Delete this comment?')) return;
    try {
      const res = await fetch(`/api/comments/${commentId}`, { method: 'DELETE' });
      const data = await res.json();
      if (data.success) {
        setComments((prev) => removeFromTree(prev, commentId));
        setCommentCount((prev) => Math.max(0, prev - 1));
        toast({ title: 'Comment deleted' });
      } else {
        toast({ title: data.error || 'Failed to delete comment', variant: 'destructive' });
      }
    } catch {
      toast({ title: 'Failed to delete comment', variant: 'destructive' });
    }
  }, [toast]);

  // ── SA: Edit Discussion ────────────────────────────────────────────────────

  const handleStartEditDiscussion = () => {
    if (!discussion) return;
    setEditDiscussionForm({ title: discussion.title, body: discussion.body, category: discussion.category });
    setEditingDiscussion(true);
  };

  const handleSaveDiscussion = async () => {
    if (!discussion || !editDiscussionForm.title.trim()) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/discussions/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editDiscussionForm),
      });
      const data = await res.json();
      if (data.success) {
        setDiscussion((prev) => prev ? { ...prev, ...editDiscussionForm } : prev);
        setEditingDiscussion(false);
        toast({ title: 'Discussion updated' });
      } else {
        toast({ title: data.error || 'Failed to update discussion', variant: 'destructive' });
      }
    } catch {
      toast({ title: 'Failed to update discussion', variant: 'destructive' });
    } finally {
      setSubmitting(false);
    }
  };

  // ── SA: Delete Discussion ─────────────────────────────────────────────────

  const handleDeleteDiscussion = async () => {
    if (!window.confirm('Permanently delete this discussion and all its comments?')) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/discussions/${id}`, { method: 'DELETE' });
      const data = await res.json();
      if (data.success) {
        toast({ title: 'Discussion deleted' });
        router.push('/discussions');
      } else {
        toast({ title: data.error || 'Failed to delete discussion', variant: 'destructive' });
      }
    } catch {
      toast({ title: 'Failed to delete discussion', variant: 'destructive' });
    } finally {
      setSubmitting(false);
    }
  };

  const sortedComments = useMemo(() => {
    const sortTree = (nodes: ThreadComment[]): ThreadComment[] => {
      // Sort the current level of comments
      const sorted = [...nodes].sort((a, b) => {
        if (sortOption === 'newest') {
          return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        } else if (sortOption === 'mostLiked') {
          return b.likesCount - a.likesCount;
        }
        // oldest fallback
        return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      });

      // Child replies ALWAYS sort oldest -> newest (chronological thread flow)
      return sorted.map((c) => ({
        ...c,
        replies: [...(c.replies || [])].sort(
          (r1, r2) => new Date(r1.createdAt).getTime() - new Date(r2.createdAt).getTime()
        ),
      }));
    };

    return sortTree(comments);
  }, [comments, sortOption]);

  // ── Render ─────────────────────────────────────────────────────────────────

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!discussion) {
    return (
      <div className="space-y-4">
        <p className="text-muted-foreground">Discussion not found.</p>
        <Button onClick={() => router.push('/discussions')}>Back</Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link href="/discussions">
            <Button variant="ghost" size="icon">
              <ArrowLeft className="h-4 w-4" />
            </Button>
          </Link>
          <div>
            <h1 className="text-2xl font-bold">{discussion.title}</h1>
            <p className="text-sm text-muted-foreground">
              by {discussion.createdBy.nameEnglish} •{' '}
              {relativeTime(discussion.createdAt)}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="outline">{discussion.category}</Badge>
          {discussion.isClosed && <Badge variant="destructive">Stopped</Badge>}
          {isSuperAdmin && (
            <>
              <Button variant="outline" size="icon" onClick={handleStartEditDiscussion} disabled={submitting} title="Edit discussion">
                <Pencil className="h-4 w-4" />
              </Button>
              <Button variant="outline" size="icon" onClick={handleDeleteDiscussion} disabled={submitting} className="text-destructive hover:text-destructive" title="Delete discussion">
                <Trash2 className="h-4 w-4" />
              </Button>
              <Button
                variant="destructive"
                onClick={handleStopToggle}
                disabled={submitting}
              >
                {discussion.isClosed ? 'Resume Discussion' : 'Stop Discussion'}
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Thread body */}
      <Card>
        <CardHeader>
          <CardTitle>Thread</CardTitle>
        </CardHeader>
        <CardContent>
          {editingDiscussion ? (
            <div className="space-y-3">
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1 block">Title</label>
                <Input
                  value={editDiscussionForm.title}
                  onChange={(e) => setEditDiscussionForm((p) => ({ ...p, title: e.target.value }))}
                />
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1 block">Body</label>
                <Textarea
                  value={editDiscussionForm.body}
                  onChange={(e) => setEditDiscussionForm((p) => ({ ...p, body: e.target.value }))}
                  className="min-h-[120px]"
                />
              </div>
              <div className="flex gap-2 justify-end">
                <Button variant="ghost" size="sm" onClick={() => setEditingDiscussion(false)} disabled={submitting}>
                  <X className="h-3 w-3 mr-1" /> Cancel
                </Button>
                <Button size="sm" onClick={handleSaveDiscussion} disabled={submitting || !editDiscussionForm.title.trim()}>
                  {submitting && <Loader2 className="h-3 w-3 animate-spin mr-1" />}
                  <Check className="h-3 w-3 mr-1" /> Save
                </Button>
              </div>
            </div>
          ) : (
            <p className="whitespace-pre-wrap text-sm leading-7">{discussion.body}</p>
          )}
        </CardContent>
      </Card>

      {/* Comments */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle>
              Comments{' '}
              {commentCount > 0 && (
                <span className="text-muted-foreground font-normal text-sm">
                  ({commentCount})
                </span>
              )}
            </CardTitle>
            <Select value={sortOption} onValueChange={(v: any) => setSortOption(v)}>
              <SelectTrigger className="w-[140px] h-8 text-xs">
                <SelectValue placeholder="Sort by" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="oldest">Oldest First</SelectItem>
                <SelectItem value="newest">Newest First</SelectItem>
                <SelectItem value="mostLiked">Most Liked</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          {/* Root comment composer */}
          {!discussion.isClosed && (
            <div className="flex gap-2.5">
              {session?.user && (
                <CommentAvatar
                  name={
                    (session.user as { nameEnglish?: string })?.nameEnglish ??
                    session.user.name ??
                    'Me'
                  }
                />
              )}
              <div className="flex-1 space-y-2">
                <Textarea
                  value={rootCommentBody}
                  onChange={(e) => setRootCommentBody(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                      e.preventDefault();
                      if (rootCommentBody.trim() && !submitting) handlePostRootComment();
                    }
                  }}
                  placeholder="Write a comment… (Ctrl+Enter to post)"
                  className="min-h-[80px] resize-none rounded-2xl text-sm"
                />
                <div className="flex items-center justify-end">
                  <Button
                    onClick={handlePostRootComment}
                    disabled={submitting || !rootCommentBody.trim()}
                    size="sm"
                  >
                    {submitting && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
                    Post Comment
                  </Button>
                </div>
              </div>
            </div>
          )}

          {/* Comment list */}
          {sortedComments.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-8">
              No comments yet. Be the first to start the discussion!
            </p>
          ) : (
            <div className="space-y-5">
              {sortedComments.map((comment) => (
                <CommentNode
                  key={comment.id}
                  comment={comment}
                  depth={0}
                  closed={discussion.isClosed}
                  replyingTo={replyingTo}
                  setReplyingTo={setReplyingTo}
                  replyBody={replyBody}
                  setReplyBody={setReplyBody}
                  onPostReply={handlePostReply}
                  submittingReply={submittingReply}
                  expandedReplies={expandedReplies}
                  setExpandedReplies={setExpandedReplies}
                  onLike={handleLike}
                  rootCommentId={comment.id}
                  currentUserId={currentUserId}
                  isSuperAdminUser={isSuperAdmin}
                  onEditComment={handleEditComment}
                  onDeleteComment={handleDeleteComment}
                  editingCommentId={editingCommentId}
                  editingCommentBody={editingCommentBody}
                  setEditingCommentBody={setEditingCommentBody}
                  onSaveCommentEdit={handleSaveCommentEdit}
                />
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
