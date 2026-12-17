import { CKEditor } from '@ckeditor/ckeditor5-react';
import {
  Alignment,
  AutoLink,
  Autoformat,
  BlockQuote,
  Bold,
  ButtonView,
  ClassicEditor,
  Essentials,
  FontColor,
  FontFamily,
  FontSize,
  Heading,
  Highlight,
  HorizontalLine,
  IconImageAssetManager,
  ImageBlock,
  ImageCaption,
  ImageResize,
  ImageStyle,
  ImageTextAlternative,
  ImageToolbar,
  ImageUpload,
  Italic,
  Link,
  List,
  Paragraph,
  PasteFromOffice,
  Plugin,
  RemoveFormat,
  Strikethrough,
  Table,
  TableCaption,
  TableToolbar,
  Underline,
  type Editor,
  type EditorConfig,
  type FileLoader,
  type UploadAdapter,
} from 'ckeditor5';
import 'ckeditor5/ckeditor5.css';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { assetUrl } from '../api';
import { markdownToHtml, isRichHtml, type EditorTool, type RichLevel } from '../engine';
import { assetsForBrowser, assetsForStorage } from '../website/rich';

/*
 * The text editor of the website builder (CKEditor 5). Which tools it shows comes from the field (its level) and from
 * the project (Website → Page → Text editor); only the plugins of those tools are loaded, so pasted or typed content
 * outside them is dropped by the editor itself. Pictures are uploaded to (or chosen from) the project's own files.
 * What it produces is cleaned again by the server and by the website (engine/rich.ts).
 *
 * The licence key comes from VITE_CKEDITOR_LICENSE_KEY: "GPL" (the default) for the open-source licence, or a
 * commercial key from CKSource.
 */

export interface RichEditorProps {
  value: string;
  onChange: (html: string) => void;
  level: RichLevel;
  tools: EditorTool[];
  /* Text colours offered first (the website's theme). */
  colours?: { color: string; label: string }[];
  disabled?: boolean;
  placeholder?: string;
  /* Uploads a picture to the project; resolves to the new file's id. */
  uploadPicture?: (file: File) => Promise<string>;
  /* Lets the user choose one of the project's pictures; resolves to its id (null = cancelled). */
  pickPicture?: () => Promise<string | null>;
  label?: string;
  /* Fonts offered in a font menu (descriptions): CSS font lists, see engine RICH_FONTS. */
  fonts?: readonly { label: string; value: string }[];
  /* Tools that do not fit on one line go into a "more" menu instead of a second line (narrow places). */
  groupToolbar?: boolean;
}

const LICENSE_KEY = ((import.meta.env.VITE_CKEDITOR_LICENSE_KEY as string | undefined) || 'GPL').trim();

/* Stored text → what the editor loads: older Markdown is converted, pictures point at the API. */
const toEditor = (v: string) => assetsForBrowser(isRichHtml(v) ? v : markdownToHtml(v));
/* Editor output → what is stored. */
const fromEditor = (html: string) => assetsForStorage(html.replace(/\sdata-list-item-id="[^"]*"/g, ''));

class Uploader implements UploadAdapter {
  private aborted = false;
  constructor(
    private loader: FileLoader,
    private send: (file: File) => Promise<string>,
  ) {}
  async upload(): Promise<Record<string, string>> {
    const file = await this.loader.file;
    if (!file) throw new Error('No file');
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) throw new Error('Use a PNG, JPEG or WEBP picture');
    if (file.size > 5 * 1024 * 1024) throw new Error('Pictures can be up to 5 MB');
    const id = await this.send(file);
    if (this.aborted) throw new Error('Cancelled');
    return { default: assetUrl(id)! };
  }
  abort() {
    this.aborted = true;
  }
}

export default function RichEditor({ value, onChange, level, tools, colours, disabled, placeholder, uploadPicture, pickPicture, label, fonts, groupToolbar }: RichEditorProps) {
  const editorRef = useRef<Editor | null>(null);
  /* The last text this editor produced or loaded: a different `value` came from outside (undo, a restored version…). */
  const last = useRef(value);
  const current = useRef(value);
  current.current = value;
  const loading = useRef(false);
  const initial = useRef(toEditor(value));
  const callbacks = useRef({ onChange, uploadPicture, pickPicture });
  callbacks.current = { onChange, uploadPicture, pickPicture };
  const [failed, setFailed] = useState<string | null>(null);

  const config = useMemo<EditorConfig>(() => {
    const has = (t: EditorTool) => tools.includes(t);
    const plugins: EditorConfig['plugins'] = [Essentials, Paragraph, Bold, Italic, Autoformat, PasteFromOffice, RemoveFormat];
    const items: string[] = [];
    if (has('headings')) {
      plugins.push(Heading);
      items.push('heading', '|');
    }
    if (fonts?.length) {
      plugins.push(FontFamily);
      items.push('fontFamily');
    }
    items.push('bold', 'italic');
    if (has('emphasis')) {
      plugins.push(Underline, Strikethrough);
      items.push('underline', 'strikethrough');
    }
    if (has('fontSize')) {
      plugins.push(FontSize);
      items.push('fontSize');
    }
    if (has('colours')) {
      plugins.push(FontColor, Highlight);
      items.push('fontColor', 'highlight');
    }
    items.push('|');
    if (has('links')) {
      plugins.push(Link, AutoLink);
      items.push('link');
    }
    if (has('lists')) {
      plugins.push(List);
      items.push('bulletedList', 'numberedList');
    }
    if (has('alignment')) {
      plugins.push(Alignment);
      items.push('alignment');
    }
    if (has('quotes')) {
      plugins.push(BlockQuote);
      items.push('blockQuote');
    }
    if (has('lines')) {
      plugins.push(HorizontalLine);
      items.push('horizontalLine');
    }
    if (has('tables')) {
      plugins.push(Table, TableToolbar, TableCaption);
      items.push('insertTable');
    }
    if (has('pictures')) {
      plugins.push(ImageBlock, ImageCaption, ImageStyle, ImageToolbar, ImageResize, ImageTextAlternative);
      if (callbacks.current.uploadPicture) {
        /* Uploads go to the project's files (the same as the builder's picture library). */
        class ProjectUpload extends Plugin {
          static get pluginName() {
            return 'ProjectUpload' as const;
          }
          static get requires() {
            return [ImageUpload] as const;
          }
          init() {
            this.editor.plugins.get('FileRepository').createUploadAdapter = (loader: FileLoader) => new Uploader(loader, (f) => callbacks.current.uploadPicture!(f));
          }
        }
        plugins.push(ImageUpload, ProjectUpload);
        items.push('uploadImage');
      }
      if (callbacks.current.pickPicture) {
        class ProjectPictures extends Plugin {
          static get pluginName() {
            return 'ProjectPictures' as const;
          }
          init() {
            const editor = this.editor;
            editor.ui.componentFactory.add('projectPicture', (locale) => {
              const b = new ButtonView(locale);
              b.set({ label: 'Picture from the project library', icon: IconImageAssetManager, tooltip: true });
              b.on('execute', () => {
                void callbacks.current.pickPicture?.().then((id) => {
                  if (id) editor.execute('insertImage', { source: assetUrl(id)! });
                  editor.editing.view.focus();
                });
              });
              return b;
            });
          }
        }
        plugins.push(ProjectPictures);
        items.push('projectPicture');
      }
    }
    items.push('|', 'removeFormat', 'undo', 'redo');
    return {
      licenseKey: LICENSE_KEY,
      plugins,
      toolbar: { items, shouldNotGroupWhenFull: !groupToolbar },
      placeholder,
      initialData: initial.current,
      heading: {
        options: [
          { model: 'paragraph', title: 'Paragraph', class: 'ck-heading_paragraph' },
          ...(level === 'full' ? [{ model: 'heading2' as const, view: 'h2', title: 'Large heading', class: 'ck-heading_heading2' }] : []),
          { model: 'heading3', view: 'h3', title: 'Heading', class: 'ck-heading_heading3' },
          { model: 'heading4', view: 'h4', title: 'Small heading', class: 'ck-heading_heading4' },
        ],
      },
      fontSize: { options: ['tiny', 'small', 'default', 'big', 'huge'] },
      fontFamily: { options: ['default', ...(fonts ?? []).map((f) => f.value)], supportAllValues: false },
      fontColor: { colors: colours?.length ? colours : undefined, colorPicker: { format: 'hex' }, documentColors: 6 },
      alignment: {
        options: [
          { name: 'left', className: 'ws-al-left' },
          { name: 'center', className: 'ws-al-center' },
          { name: 'right', className: 'ws-al-right' },
          { name: 'justify', className: 'ws-al-justify' },
        ],
      },
      link: { addTargetToExternalLinks: true, defaultProtocol: 'https://', allowedProtocols: ['https?', 'mailto', 'tel'] },
      table: { contentToolbar: ['tableColumn', 'tableRow', 'mergeTableCells', 'toggleTableCaption'] },
      image: {
        toolbar: ['imageStyle:block', 'imageStyle:alignBlockLeft', 'imageStyle:alignBlockRight', '|', 'imageStyle:alignLeft', 'imageStyle:alignRight', '|', 'toggleImageCaption', 'imageTextAlternative', '|', 'resizeImage'],
        styles: { options: ['block', 'alignBlockLeft', 'alignBlockRight', 'alignLeft', 'alignRight'] },
        resizeUnit: '%',
        resizeOptions: [
          { name: 'resizeImage:original', value: null, label: 'Original size' },
          { name: 'resizeImage:25', value: '25', label: '25%' },
          { name: 'resizeImage:50', value: '50', label: '50%' },
          { name: 'resizeImage:75', value: '75', label: '75%' },
        ],
        upload: { types: ['png', 'jpeg', 'webp'] },
      },
      ...(label ? { label } : {}),
    };
    // The editor is created once per set of tools (the parent keys it on them).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /*
   * A value from outside (undo, restore, the server's cleaned copy) replaces the editor's content. A layout effect: it runs
   * in the same task as the render, so no keystroke can come between them. (A later effect could see the echo of an older
   * keystroke after a newer one was typed, take it for a value from outside and put the older text back, the cursor at
   * the start: seen on slow phones.)
   */
  useLayoutEffect(() => {
    const editor = editorRef.current;
    if (!editor || value === last.current) return;
    last.current = value;
    loading.current = true;
    try {
      editor.setData(toEditor(value));
    } finally {
      loading.current = false;
    }
  }, [value]);

  if (failed)
    return (
      <div className="stack" style={{ gap: 4 }}>
        <textarea className="inp" rows={level === 'full' ? 10 : 4} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} />
        <span className="small danger-text">The text editor could not start ({failed}); the text is shown as HTML.</span>
      </div>
    );

  return (
    <div className={`wb-editor wb-editor-${level}`}>
      <CKEditor
        editor={ClassicEditor}
        config={config}
        disabled={disabled}
        onReady={(editor) => {
          editorRef.current = editor;
          /* If the value changed while the editor was starting, show the newest one. */
          if (current.current !== last.current) {
            last.current = current.current;
            loading.current = true;
            editor.setData(toEditor(current.current));
            loading.current = false;
          }
        }}
        onAfterDestroy={() => {
          editorRef.current = null;
        }}
        onChange={(_e, editor) => {
          if (loading.current) return;
          const html = fromEditor(editor.getData());
          if (html === last.current) return;
          last.current = html;
          callbacks.current.onChange(html);
        }}
        onError={(error) => setFailed(error?.message ?? 'error')}
      />
    </div>
  );
}
