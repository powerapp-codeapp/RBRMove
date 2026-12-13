import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import Popper from '@mui/material/Popper';
import {
  MessageSquare,
  X,
  Send,
  CheckCircle2,
  Lock,
  Tag,
  Check,
  ChevronDown,
  PanelRightOpen,
  PanelRightClose,
} from 'lucide-react';
import type { IssueComment } from '../../../types/dataverse.types';
import { SharedButton, SharedTooltip } from '../../../components/shared';

export interface CommentUser {
  userId: string;
  name: string;
  email?: string;
  role?: string;
  avatar?: string;
  avatarBg?: string;
}

const formatDisplayRoleName = (rawRole?: string): string => {
  if (!rawRole) return 'Auditor';
  const r = rawRole.trim();
  const rLower = r.toLowerCase();
  if (rLower === 'it-auditor' || rLower === 'ita' || rLower === 'its' || rLower === 'tm-2' || rLower === 'it staff' || rLower === 'it aud') return 'IT Staff Auditor';
  if (rLower === 'finops-auditor' || rLower === 'fia' || rLower === 'fis' || rLower === 'tm-3' || rLower === 'fin staff' || rLower === 'fin aud') return 'Financial Staff Auditor';
  if (rLower === 'auditor' || rLower === 'staff') return 'Staff Auditor';
  if (rLower === 'it-team-coordinator' || rLower === 'ittc' || rLower === 'itt' || rLower === 'tm-4' || rLower === 'it tc') return 'IT Team Coordinator';
  if (rLower === 'finops-team-coordinator' || rLower === 'fitc' || rLower === 'fit' || rLower === 'tm-5' || rLower === 'fin tc') return 'Financial Team Coordinator';
  if (rLower === 'team-coordinator' || rLower === 'tc') return 'Team Coordinator';
  if (rLower === 'it-manager' || rLower === 'itm' || rLower === 'tm-6' || rLower === 'it mgr') return 'IT Audit Manager';
  if (rLower === 'finops-manager' || rLower === 'fim' || rLower === 'tm-7' || rLower === 'fin mgr') return 'Financial Audit Manager';
  if (rLower === 'manager' || rLower === 'mgr') return 'Audit Manager';
  if (rLower === 'it-director' || rLower === 'itd' || rLower === 'tm-8' || rLower === 'it dir') return 'IT Audit Director';
  if (rLower === 'finops-director' || rLower === 'fid' || rLower === 'tm-9' || rLower === 'fin dir') return 'Financial Audit Director';
  if (rLower === 'director' || rLower === 'dir') return 'Audit Director';
  if (rLower === 'it-vp' || rLower === 'itv' || rLower === 'tm-10' || rLower === 'it vp') return 'IT Vice President';
  if (rLower === 'finops-vp' || rLower === 'fvp' || rLower === 'tm-12' || rLower === 'fin vp') return 'Financial Audit VP';
  if (rLower === 'vp') return 'Vice President';
  return r;
};

interface FieldCommentPopoverProps {
  isOpen: boolean;
  onClose: () => void;
  targetType?: string;
  engagementId: string;
  fieldKey: string;
  fieldLabel: string;
  comments: IssueComment[];
  currentUser: CommentUser;
  availableUsers?: CommentUser[];
  placement?: 'up' | 'down';
  canAddComment?: boolean;
  readOnlyMessage?: string;
  onAddComment: (text: string, taggedUser?: CommentUser) => void;
  onResolveComment: (commentId: string) => void;
}

export const FieldCommentPopover: React.FC<FieldCommentPopoverProps> = ({
  isOpen,
  onClose,
  fieldKey: _fieldKey,
  fieldLabel,
  comments = [],
  currentUser,
  availableUsers = [],
  placement = 'down',
  canAddComment = true,
  readOnlyMessage,
  onAddComment,
  onResolveComment,
}) => {
  const [commentText, setCommentText] = useState('');
  const [selectedTaggedUser, setSelectedTaggedUser] = useState<CommentUser | null>(null);
  const [isTagDropdownOpen, setIsTagDropdownOpen] = useState(false);
  const [isDrawerMode, setIsDrawerMode] = useState(false);
  const [resolvedAnchorEl, setResolvedAnchorEl] = useState<HTMLElement | null>(null);
  const tagDropdownRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const anchorMarkerRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const parent = anchorMarkerRef.current?.parentElement || null;
    if (parent && parent !== resolvedAnchorEl) {
      setResolvedAnchorEl(parent);
    }
  }, [isOpen, resolvedAnchorEl]);

  // Close tag dropdown on click outside
  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (tagDropdownRef.current && !tagDropdownRef.current.contains(e.target as Node)) {
        setIsTagDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  if (!isOpen) {
    return <span ref={anchorMarkerRef} style={{ display: 'none' }} aria-hidden="true" />;
  }

  const handlePost = () => {
    if (!commentText.trim()) return;
    onAddComment(commentText.trim(), selectedTaggedUser || undefined);
    setCommentText('');
    setSelectedTaggedUser(null);
    setIsTagDropdownOpen(false);
  };

  const unresolvedCount = comments.filter((c) => !c.isResolved).length;

  const renderInnerContent = () => (
    <>
      {/* Popover / Drawer Header */}
      <div
        style={{
          padding: '8px 12px',
          backgroundColor: '#0F172A',
          color: '#ffffff',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexShrink: 0,
          borderTopLeftRadius: isDrawerMode ? 0 : '7px',
          borderTopRightRadius: isDrawerMode ? 0 : '7px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0, flex: 1, marginRight: '8px' }}>
          <MessageSquare style={{ width: '13px', height: '13px', color: '#60A5FA', flexShrink: 0 }} />
          <SharedTooltip title={fieldLabel} placement="top">
            <span
              style={{
                fontSize: '11.5px',
                fontWeight: 600,
                letterSpacing: '0.1px',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {fieldLabel}
            </span>
          </SharedTooltip>
          {unresolvedCount > 0 && (
            <span
              style={{
                backgroundColor: '#DC2626',
                color: '#ffffff',
                fontSize: '9.5px',
                fontWeight: 600,
                padding: '1px 6px',
                borderRadius: '8px',
                flexShrink: 0,
              }}
            >
              {unresolvedCount} Open
            </span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
          {/* Pop-out / Dock button */}
          <SharedTooltip
            title={isDrawerMode ? 'Dock back to field popover' : 'Open in side drawer'}
            placement="top"
          >
            <button
              type="button"
              onClick={() => setIsDrawerMode(!isDrawerMode)}
              aria-label={isDrawerMode ? 'Dock to field popover' : 'Pop out to side drawer'}
              style={{
                border: 'none',
                background: 'none',
                color: '#94A3B8',
                cursor: 'pointer',
                padding: '2px 4px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: '3px',
                transition: 'color 0.15s ease',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.color = '#ffffff')}
              onMouseLeave={(e) => (e.currentTarget.style.color = '#94A3B8')}
            >
              {isDrawerMode ? (
                <PanelRightClose style={{ width: '14px', height: '14px' }} />
              ) : (
                <PanelRightOpen style={{ width: '14px', height: '14px' }} />
              )}
            </button>
          </SharedTooltip>

          {/* Close button */}
          <SharedTooltip title="Close" placement="top">
            <button
              type="button"
              onClick={() => {
                setIsDrawerMode(false);
                onClose();
              }}
              aria-label="Close Popover"
              style={{
                border: 'none',
                background: 'none',
                color: '#94A3B8',
                cursor: 'pointer',
                padding: '2px 4px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: '3px',
                transition: 'color 0.15s ease',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.color = '#ffffff')}
              onMouseLeave={(e) => (e.currentTarget.style.color = '#94A3B8')}
            >
              <X style={{ width: '14px', height: '14px' }} />
            </button>
          </SharedTooltip>
        </div>
      </div>

      {/* Comments List */}
      <div
        className="slim-light-scrollbar"
        style={{
          maxHeight: isDrawerMode ? 'none' : '260px',
          flex: isDrawerMode ? 1 : 'unset',
          overflowY: 'auto',
          padding: '12px',
          display: 'flex',
          flexDirection: 'column',
          gap: '10px',
          backgroundColor: '#F8FAFC',
          scrollbarWidth: 'thin',
          scrollbarColor: '#CBD5E1 transparent',
        }}
      >
        {comments.length === 0 ? (
          <div style={{ textAlign: 'center', padding: isDrawerMode ? '48px 12px' : '24px 8px', color: '#94A3B8', fontSize: '11px' }}>
            No comments yet on this field.
            <br />
            Tag a team member or leave a review note below!
          </div>
        ) : (
          comments.map((c) => {
            const normTaggedId = (c.taggedUserId || '').replace(/[{}]/g, '').trim().toLowerCase();
            const normCurrentId = (currentUser.userId || '').replace(/[{}]/g, '').trim().toLowerCase();
            const normTaggedName = (c.taggedUserName || '').trim().toLowerCase();
            const normCurrentName = (currentUser.name || '').trim().toLowerCase();
            const isTaggedToCurrentUser = Boolean(
              c.taggedUserId &&
                ((normTaggedId && normCurrentId && normTaggedId === normCurrentId) ||
                  (normTaggedName && normCurrentName && normTaggedName === normCurrentName))
            );
            const canResolve = canAddComment && (!c.taggedUserId || isTaggedToCurrentUser);

            // Resolve actual role of the comment author from engagement availableUsers or currentUser (engagement-scoped)
            const authorIdLower = (c.authorId || '').replace(/[{}]/g, '').trim().toLowerCase();
            const authorNameLower = (c.authorName || '').trim().toLowerCase();
            const matchedAuthor = availableUsers.find((u) => {
              const uIdLower = (u.userId || '').replace(/[{}]/g, '').trim().toLowerCase();
              const uNameLower = (u.name || '').trim().toLowerCase();
              if (authorIdLower && uIdLower && authorIdLower === uIdLower) return true;
              if (
                authorNameLower &&
                uNameLower &&
                (authorNameLower === uNameLower ||
                  uNameLower.includes(authorNameLower) ||
                  authorNameLower.includes(uNameLower))
              ) {
                return true;
              }
              return false;
            });

            const currentIdLower = (currentUser.userId || '').replace(/[{}]/g, '').trim().toLowerCase();
            const currentNameLower = (currentUser.name || '').trim().toLowerCase();
            const isCurrentUserAuthor =
              (authorIdLower && currentIdLower && authorIdLower === currentIdLower) ||
              (authorNameLower &&
                currentNameLower &&
                (authorNameLower === currentNameLower ||
                  authorNameLower.includes(currentNameLower)));

            const resolvedAuthorRole = formatDisplayRoleName(
              matchedAuthor?.role ||
                c.authorRole ||
                (isCurrentUserAuthor ? currentUser.role : undefined) ||
                'Auditor'
            );

            return (
              <div
                key={c.commentId}
                style={{
                  backgroundColor: c.isResolved ? '#F0FDF4' : '#ffffff',
                  border: c.isResolved ? '1px solid #BBF7D0' : '1px solid #E2E8F0',
                  borderRadius: '6px',
                  padding: '9px 11px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '5px',
                  boxShadow: '0 1px 3px rgba(0,0,0,0.03)',
                }}
              >
                {/* Author & Header: Row 1 = Name, Row 2 = Role + Date/Time */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                  <div style={{ fontSize: '12px', fontWeight: 600, color: '#0F172A', lineHeight: 1.25 }}>
                    {c.authorName || 'Reviewer'}
                  </div>
                  <div style={{ fontSize: '10px', color: '#64748B', display: 'flex', alignItems: 'center', gap: '5px' }}>
                    <span>{resolvedAuthorRole}</span>
                    <span style={{ color: '#CBD5E1' }}>•</span>
                    <span>
                      {c.createdAt
                        ? new Date(c.createdAt).toLocaleDateString([], { month: 'short', day: 'numeric' }) +
                          ', ' +
                          new Date(c.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                        : 'Recently'}
                    </span>
                  </div>
                </div>

                {/* Tagged User Pill */}
                {c.taggedUserName && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '4px', marginTop: '1px' }}>
                    <span
                      style={{
                        fontSize: '10px',
                        fontWeight: 500,
                        color: '#4338CA',
                        backgroundColor: '#EEF2FF',
                        border: '1px solid #C7D2FE',
                        padding: '1px 6px',
                        borderRadius: '4px',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '3px',
                      }}
                    >
                      <Tag style={{ width: '9px', height: '9px', color: '#6366F1' }} />
                      <span>Assigned to @{c.taggedUserName}</span>
                    </span>
                  </div>
                )}

                {/* Comment Text */}
                <p
                  style={{
                    fontSize: '11.5px',
                    color: '#1E293B',
                    margin: '2px 0 0 0',
                    lineHeight: 1.45,
                    wordBreak: 'break-word',
                  }}
                >
                  {c.content}
                </p>

                {/* Resolution Footer Row */}
                <div
                  style={{
                    marginTop: '3px',
                    paddingTop: '5px',
                    borderTop: '1px dashed #E2E8F0',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '8px',
                  }}
                >
                  {c.isResolved ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '5px', color: '#166534', fontSize: '10.5px', fontWeight: 600 }}>
                      <CheckCircle2 style={{ width: '12px', height: '12px', color: '#166534' }} />
                      <span>Resolved by {c.resolvedByName || 'Reviewer'}</span>
                    </div>
                  ) : (
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                      {c.taggedUserName && !canResolve ? (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '4px', color: '#B45309', fontSize: '10px' }}>
                          <Lock style={{ width: '10px', height: '10px' }} />
                          <span>Requires @{c.taggedUserName} to resolve</span>
                        </div>
                      ) : (
                        <div style={{ fontSize: '10px', color: '#64748B' }}>
                          {c.taggedUserName ? 'You are assigned' : 'Generic thread (anyone can resolve)'}
                        </div>
                      )}

                      <SharedTooltip
                        title={canResolve ? 'Click to mark this comment as done' : `Only @${c.taggedUserName} can resolve`}
                        placement="top"
                      >
                        <SharedButton
                          variant={canResolve ? 'success' : 'secondary'}
                          size="small"
                          disabled={!canResolve}
                          onClick={() => onResolveComment(c.commentId)}
                          startIcon={<Check style={{ width: '10px', height: '10px' }} />}
                          style={{
                            padding: '2px 8px',
                            minHeight: '24px',
                            fontSize: '10.5px',
                            fontWeight: 600,
                            backgroundColor: canResolve ? '#16A34A' : '#E2E8F0',
                            color: canResolve ? '#FFFFFF' : '#94A3B8',
                            border: canResolve ? '1px solid #15803D' : '1px solid #CBD5E1',
                            borderRadius: '4px',
                          }}
                        >
                          Mark Done
                        </SharedButton>
                      </SharedTooltip>
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Add New Comment Box (or Read-Only / Sealed notice) */}
      {canAddComment ? (
        <div
          style={{
            padding: '10px 12px',
            borderTop: '1px solid #E2E8F0',
            backgroundColor: '#ffffff',
            display: 'flex',
            flexDirection: 'column',
            gap: '7px',
            borderBottomLeftRadius: isDrawerMode ? 0 : '7px',
            borderBottomRightRadius: isDrawerMode ? 0 : '7px',
          }}
        >
        {/* Tag Picker Row */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', position: 'relative' }} ref={tagDropdownRef}>
          {selectedTaggedUser ? (
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                backgroundColor: '#EEF2FF',
                border: '1px solid #C7D2FE',
                borderRadius: '4px',
                padding: '1px 6px',
                fontSize: '10.5px',
                color: '#3730A3',
                fontWeight: 600,
              }}
            >
              <Tag style={{ width: '10px', height: '10px', color: '#6366F1' }} />
              <span>Tagging: @{selectedTaggedUser.name}</span>
              <button
                type="button"
                onClick={() => setSelectedTaggedUser(null)}
                aria-label="Remove tagged user"
                style={{ border: 'none', background: 'none', color: '#6366F1', cursor: 'pointer', padding: '0 2px', fontSize: '13px', lineHeight: 1 }}
              >
                ×
              </button>
            </div>
          ) : (
            <SharedButton
              variant="secondary"
              size="small"
              onClick={() => setIsTagDropdownOpen(!isTagDropdownOpen)}
              startIcon={<Tag style={{ width: '10px', height: '10px', color: '#64748B' }} />}
              endIcon={<ChevronDown style={{ width: '10px', height: '10px' }} />}
              style={{
                fontSize: '10.5px',
                padding: '2px 7px',
                minHeight: '24px',
                fontWeight: 500,
              }}
            >
              @Tag a Person (Strict Resolution)
            </SharedButton>
          )}

          {/* Tag Dropdown Menu (Flat list with role name in brackets) */}
          {isTagDropdownOpen && availableUsers.length > 0 && (
            <div
              className="slim-light-scrollbar"
              style={{
                position: 'absolute',
                bottom: 'calc(100% + 6px)',
                left: 0,
                width: '260px',
                backgroundColor: '#ffffff',
                border: '1px solid #CBD5E1',
                borderRadius: '6px',
                boxShadow: '0 10px 28px rgba(15, 23, 42, 0.18), 0 2px 6px rgba(15, 23, 42, 0.08)',
                zIndex: 600,
                maxHeight: '200px',
                overflowY: 'auto',
                padding: '4px 0',
                scrollbarWidth: 'thin',
                scrollbarColor: '#CBD5E1 transparent',
              }}
            >
              {availableUsers.map((u) => (
                <button
                  key={u.userId}
                  type="button"
                  onClick={() => {
                    setSelectedTaggedUser(u);
                    setIsTagDropdownOpen(false);
                  }}
                  style={{
                    width: '100%',
                    padding: '6px 12px',
                    border: 'none',
                    background: 'none',
                    textAlign: 'left',
                    cursor: 'pointer',
                    fontSize: '11.5px',
                    fontWeight: 500,
                    color: '#1E293B',
                    display: 'block',
                    transition: 'background-color 0.1s ease',
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.backgroundColor = '#EEF2FF';
                    e.currentTarget.style.color = '#000099';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.backgroundColor = 'transparent';
                    e.currentTarget.style.color = '#1E293B';
                  }}
                >
                  <span>{u.name}</span>
                  {u.role && (
                    <span
                      style={{
                        fontWeight: 400,
                        color: '#64748B',
                        fontSize: '11px',
                        marginLeft: '5px',
                      }}
                    >
                      ({formatDisplayRoleName(u.role)})
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Text Input with Send Button */}
        <div style={{ display: 'flex', gap: '6px', alignItems: 'flex-end' }}>
          <div style={{ flex: 1 }}>
            <textarea
              className="slim-light-scrollbar"
              rows={isDrawerMode ? 3 : 2}
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                  e.preventDefault();
                  handlePost();
                }
              }}
              placeholder={
                selectedTaggedUser
                  ? `Write note for @${selectedTaggedUser.name}...`
                  : 'Add a comment or observation... (Ctrl+Enter)'
              }
              style={{
                width: '100%',
                boxSizing: 'border-box',
                padding: '6px 8px',
                fontSize: '11.5px',
                fontWeight: 400,
                lineHeight: 1.4,
                color: '#1E293B',
                backgroundColor: '#ffffff',
                border: '1px solid #CBD5E1',
                borderRadius: '6px',
                outline: 'none',
                resize: 'none',
                fontFamily: 'inherit',
                display: 'block',
                transition: 'border-color 0.15s ease',
                scrollbarWidth: 'thin',
                scrollbarColor: '#CBD5E1 transparent',
              }}
              onFocus={(e) => (e.target.style.borderColor = '#000099')}
              onBlur={(e) => (e.target.style.borderColor = '#CBD5E1')}
            />
          </div>
          <SharedTooltip title="Post comment (Ctrl+Enter)" placement="top">
            <SharedButton
              variant="primary"
              size="small"
              onClick={handlePost}
              disabled={!commentText.trim()}
              aria-label="Post comment"
              style={{
                height: isDrawerMode ? '60px' : '44px',
                padding: '0 10px',
                minWidth: '34px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Send style={{ width: '12px', height: '12px' }} />
            </SharedButton>
          </SharedTooltip>
        </div>
      </div>
      ) : (
        <div
          style={{
            padding: '10px 12px',
            borderTop: '1px solid #E2E8F0',
            backgroundColor: '#F8FAFC',
            fontSize: '11px',
            color: '#64748B',
            borderBottomLeftRadius: isDrawerMode ? 0 : '7px',
            borderBottomRightRadius: isDrawerMode ? 0 : '7px',
          }}
        >
          {readOnlyMessage || 'Comments are locked in Read-Only mode.'}
        </div>
      )}
    </>
  );

  // When in Drawer Mode, render directly to document.body via Portal starting at top: 0
  // so it sits entirely on top of the global header and page title bar!
  if (isDrawerMode) {
    return (
      <>
        <span ref={anchorMarkerRef} style={{ display: 'none' }} aria-hidden="true" />
        {createPortal(
          <div
            ref={popoverRef}
            className="slim-light-scrollbar"
            data-field-comment-drawer="true"
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'fixed',
              top: 0,
              bottom: 0,
              right: 0,
              width: '390px',
              maxWidth: '92vw',
              backgroundColor: '#ffffff',
              borderLeft: '1px solid #CBD5E1',
              boxShadow: '-8px 0 32px rgba(0,0,0,0.18)',
              zIndex: 99999,
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              textAlign: 'left',
              animation: 'slideInRight 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
            }}
          >
            {renderInnerContent()}
          </div>,
          document.body
        )}
      </>
    );
  }

  const activeAnchor = resolvedAnchorEl || anchorMarkerRef.current?.parentElement || null;

  // Normal in-situ popover mode rendered via MUI Popper in document.body so parent
  // scroll containers, sticky headers, and narrow column edges never crop the popover.
  return (
    <>
      <span ref={anchorMarkerRef} style={{ display: 'none' }} aria-hidden="true" />
      <Popper
        open={isOpen && Boolean(activeAnchor)}
        anchorEl={activeAnchor}
        placement={placement === 'up' ? 'top-end' : 'bottom-end'}
        style={{ zIndex: 99999 }}
        modifiers={[
          { name: 'offset', options: { offset: [0, 6] } },
          {
            name: 'preventOverflow',
            options: { boundary: 'viewport', padding: 12, altAxis: true },
          },
          {
            name: 'flip',
            options: { fallbackPlacements: ['top-end', 'bottom-start', 'top-start'] },
          },
        ]}
      >
        <div
          ref={popoverRef}
          className="field-comment-container slim-light-scrollbar"
          data-field-comment-container="true"
          onClick={(e) => e.stopPropagation()}
          style={{
            width: '360px',
            maxWidth: '92vw',
            backgroundColor: '#ffffff',
            borderRadius: '8px',
            border: '1px solid #CBD5E1',
            boxShadow: '0 16px 36px rgba(0,0,0,0.18), 0 2px 8px rgba(0,0,0,0.06)',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'visible',
            textAlign: 'left',
            animation: 'fadeIn 0.15s ease',
          }}
        >
          {renderInnerContent()}
        </div>
      </Popper>
    </>
  );
};
