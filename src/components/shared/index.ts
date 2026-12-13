// Shared Input Components
export { SharedTextInput } from './inputs/SharedTextInput';
export type { SharedTextInputProps } from './inputs/SharedTextInput';

export { SharedAiTextInput } from './inputs/SharedAiTextInput';
export type { SharedAiTextInputProps } from './inputs/SharedAiTextInput';

export { SharedRichTextInput, RichTextToolbar } from './inputs/SharedRichTextInput';
export type {
  SharedRichTextInputProps,
  RichTextToolbarProps,
  RichTextToolbarOptions,
  FontSizeOption,
} from './inputs/SharedRichTextInput';

export { SharedAiRichTextInput } from './inputs/SharedAiRichTextInput';
export type {
  SharedAiRichTextInputProps,
  AiFormattingMenuOption,
  AiRewriteAction,
} from './inputs/SharedAiRichTextInput';

export { SharedAiRichTextWithReferenceInput } from './inputs/SharedAiRichTextWithReferenceInput';
export type { SharedAiRichTextWithReferenceInputProps } from './inputs/SharedAiRichTextWithReferenceInput';

export { SharedSelect } from './inputs/SharedSelect';
export type { SharedSelectProps, SelectOption } from './inputs/SharedSelect';

export { SharedMultiSelect } from './inputs/SharedMultiSelect';
export type { SharedMultiSelectProps } from './inputs/SharedMultiSelect';

export { SharedRadioGroup } from './inputs/SharedRadioGroup';
export type { SharedRadioGroupProps, RadioOption } from './inputs/SharedRadioGroup';

export { SharedAutocomplete } from './inputs/SharedAutocomplete';
export type { SharedAutocompleteProps } from './inputs/SharedAutocomplete';

export { SharedSearchInput } from './inputs/SharedSearchInput';
export type { SharedSearchInputProps } from './inputs/SharedSearchInput';

// Common Field Components
export { SharedFieldLabel } from './common/SharedFieldLabel';
export type { SharedFieldLabelProps } from './common/SharedFieldLabel';

export { SharedFieldError } from './common/SharedFieldError';
export type { SharedFieldErrorProps } from './common/SharedFieldError';

// New: Text Area
export { SharedTextArea } from './inputs/SharedTextArea';
export type { SharedTextAreaProps } from './inputs/SharedTextArea';

// New: Button
export { SharedButton } from './buttons/SharedButton';
export type { SharedButtonProps, SharedButtonVariant, SharedButtonSize } from './buttons/SharedButton';
export { SharedSelectButton } from './buttons/SharedSelectButton';
export type { SharedSelectButtonProps, SharedSelectButtonItem } from './buttons/SharedSelectButton';
export { BackButton, SharedBackButton } from './buttons/BackButton';
export type { BackButtonProps } from './buttons/BackButton';

// New: Table
export { SharedTable } from './SharedTable';
export type { SharedTableProps, TableColumn, SharedTableSortDirection } from './SharedTable';

// New: Accordion
export { SharedAccordion, AccordionGroup } from './SharedAccordion';
export type { SharedAccordionProps, AccordionColumn, AccordionValue, AccordionGroupProps } from './SharedAccordion';

// New: Tabs (MUI-based)
export { SharedTabs } from './tabs/SharedTabs';
export type { SharedTabsProps, SharedTabItem } from './tabs/SharedTabs';

// New: Filter Components (Multi-select filter & Checkbox)
export { SharedFilterSelect } from './inputs/SharedFilterSelect';
export type { SharedFilterSelectProps, FilterOption } from './inputs/SharedFilterSelect';

export { SharedCheckbox } from './inputs/SharedCheckbox';
export type { SharedCheckboxProps } from './inputs/SharedCheckbox';

// New: Queue & User Table Pills
export { QueueRolePill, QueueRolePillGroup, getRoleAbbreviation } from './pills/QueueRolePill';
export type { QueueRolePillProps, QueueRolePillGroupProps } from './pills/QueueRolePill';

export { UserTablePill } from './pills/UserTablePill';
export type { UserTablePillProps } from './pills/UserTablePill';

// Feedback & Overlay Components
export { SharedTooltip } from './feedback/SharedTooltip';
export type { SharedTooltipProps } from './feedback/SharedTooltip';

export { SharedPopover, SharedPopoverItem } from './common/SharedPopover';
export type { SharedPopoverProps, SharedPopoverItemProps } from './common/SharedPopover';

export { SharedConfirmDialog } from './feedback/SharedConfirmDialog';
export type { SharedConfirmDialogProps } from './feedback/SharedConfirmDialog';

export { SharedToast } from './feedback/SharedToast';
export type { SharedToastProps, ToastSeverity, ToastPosition } from './feedback/SharedToast';

// AI Enhanced Components
export { AIInput } from './inputs/AIInput';
export type { AIInputProps } from './inputs/AIInput';

export { ReferenceComponent } from './inputs/ReferenceComponent';
export type { ReferenceComponentProps, FrameworkReferenceItem } from './inputs/ReferenceComponent';

// Card Components
export { IssueNavCard, SharedIssueNavCard } from './cards/IssueNavCard';
export type { IssueNavCardProps } from './cards/IssueNavCard';

// Filter Components
export { SharedListBoxFilter } from './inputs/SharedListBoxFilter';
export type { SharedListBoxFilterProps, ListBoxFilterOption } from './inputs/SharedListBoxFilter';

// Page Layout & Header Components
export { PageHeader } from './common/PageHeader';
export type { PageHeaderProps } from './common/PageHeader';



export { SharedSkeleton, SharedAuditQueueSkeleton } from './feedback/SharedSkeleton';
export type { SharedSkeletonProps, SharedAuditQueueSkeletonProps, SkeletonVariant } from './feedback/SharedSkeleton';
export { SharedRecipientSelect } from './inputs/SharedRecipientSelect';
export type { SharedRecipientSelectProps, RecipientSelectOption } from './inputs/SharedRecipientSelect';


export { SharedEmptyState } from './feedback/SharedEmptyState';
export type { SharedEmptyStateProps } from './feedback/SharedEmptyState';

export { StatusDotPill } from './badges/StatusDotPill';
export type { StatusDotPillProps } from './badges/StatusDotPill';

export { PdfPreviewDrawer } from './feedback/PdfPreviewDrawer';
export type { PdfPreviewDrawerProps } from './feedback/PdfPreviewDrawer';
