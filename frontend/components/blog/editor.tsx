"use client";
import Link from "next/link";
import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { useRouter } from "next/navigation";
import {
  blog,
  findOwnedPost,
  normalizePost,
  validatePost,
  validateImages,
  MAX_IMAGES,
  type OwnedPost,
  type PostInput,
  type PostStatus,
  type BlogImage,
} from "@/lib/blog";
import { ApiError } from "@/lib/api";
import { FormField } from "@/components/form-field";
import { ConfirmDialog, Notice, Skeleton } from "@/components/ui";
import { BlogItineraryLink } from "@/components/blog/itinerary-link";
function SavedImagePreview({
  postId,
  image,
}: {
  postId: string;
  image: BlogImage;
}) {
  const src =
    "/api/blog/posts/" +
    encodeURIComponent(postId) +
    "/images/" +
    encodeURIComponent(image.id) +
    "/preview";

  return (
    <div className="blog-media">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={image.originalName} />
    </div>
  );
}
export function OwnedEditor({ id }: { id: string }) {
  const [state, setState] = useState<{
    id: string;
    post?: OwnedPost | null;
    error?: string;
  }>({ id: "" });
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    findOwnedPost(id, controller.signal)
      .then((post) => {
        if (!controller.signal.aborted) setState({ id, post });
      })
      .catch((e) => {
        if (!controller.signal.aborted)
          setState({
            id,
            error:
              e instanceof ApiError ? e.message : "Unable to load your post.",
          });
      });
    return () => controller.abort();
  }, [id, retry]);
  if (state.id !== id) return <Skeleton />;
  if (state.error)
    return (
      <>
        <Notice error>{state.error}</Notice>
        <button
          onClick={() => {
            setState({ id: "" });
            setRetry((x) => x + 1);
          }}
        >
          Try again
        </button>
      </>
    );
  if (!state.post)
    return (
      <>
        <h2>Post not found</h2>
        <p>This post does not exist or does not belong to you.</p>
        <Link className="text-link" href="/account/blog">
          Back to my posts
        </Link>
      </>
    );
  return <BlogEditor key={id} initial={state.post} />;
}
function FilePreview({ file }: { file: File }) {
  const ref = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const url = URL.createObjectURL(file);
    const img = ref.current;
    if (img) img.src = url;
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [file]);
  // eslint-disable-next-line @next/next/no-img-element
  return <img ref={ref} alt={file.name} />;
}
export function BlogEditor({ initial }: { initial?: OwnedPost }) {
  const router = useRouter();
  const [post, setPost] = useState<OwnedPost | undefined>(initial);
  const [title, setTitle] = useState(initial?.title ?? "");
  const [body, setBody] = useState(initial?.body ?? "");
  const [tags, setTags] = useState(initial?.tags.join(", ") ?? "");
  const [selected, setSelected] = useState<File[]>([]);
  const [errors, setErrors] = useState<
    Partial<Record<keyof PostInput, string>>
  >({});
  const [error, setError] = useState("");
  const [imageError, setImageError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [pendingImage, setPendingImage] = useState<BlogImage | null>(null);
  const lock = useRef(false);
  const [uploadFailed, setUploadFailed] = useState(false);
  const needsImageReview = uploadFailed && selected.length > 0;
  const currentStatus = post?.status ?? "DRAFT";
  function selectFiles(e: ChangeEvent<HTMLInputElement>) {
    const files = [...selected, ...Array.from(e.target.files ?? [])];
    const validation = validateImages(files, post?.images.length ?? 0);
    setImageError(validation ?? "");
    if (!validation) setSelected(files);
    e.target.value = "";
  }
  function updateField(
    field: "title" | "body" | "tags",
    value: string,
  ) {
    if (field === "title") setTitle(value);
    if (field === "body") setBody(value);
    if (field === "tags") setTags(value);

    const nextTags = field === "tags" ? value : tags;

    const validation = validatePost(
      normalizePost({
        title: field === "title" ? value : title,
        body: field === "body" ? value : body,
        status: currentStatus,
        tags: nextTags.trim() ? nextTags.split(",") : [],
      }),
    );

    setErrors((previous) =>
      previous[field]
        ? { ...previous, [field]: validation[field] }
        : previous,
    );
  }

  function payload(status: PostStatus) {
    return normalizePost({
      title,
      body,
      status,
      tags: tags.trim() ? tags.split(",") : [],
    });
  }
  async function upload(saved: OwnedPost) {
    if (!selected.length) return saved;
    try {
      const result = await blog.upload(saved.id, selected);
      setSelected([]);
      setUploadFailed(false);
      setPost(result);
      return result;
    } catch (e) {
      setUploadFailed(true);
      setImageError(
        `Post saved. Image upload could not be confirmed. ${e instanceof ApiError ? e.message : "Check your connection."} Retry images without creating another post.`,
      );
      return null;
    }
  }
  async function save(status: PostStatus) {
    if (lock.current || needsImageReview) return;
    const data = payload(status);
    const validation = validatePost(data);
    setErrors(validation);
    setError("");
    setNotice("");
    if (Object.keys(validation).length) return;
    const iv = validateImages(selected, post?.images.length ?? 0);
    if (iv) {
      setImageError(iv);
      return;
    }
    lock.current = true;
    setBusy(true);
    setImageError("");
    try {
      const saved = post
        ? await blog.update(post.id, data)
        : await blog.create(data);
      setPost(saved);
      const result = await upload(saved);
      if (result) {
        setNotice(status === "PUBLISHED" ? "Story published." : "Draft saved.");
        if (!initial) router.replace(`/account/blog/${saved.id}/edit`);
      }
    } catch (e) {
      if (e instanceof ApiError && e.fields) {
        setErrors({
          title: e.fields.title,
          body: e.fields.body,
          tags: e.fields.tags,
          status: e.fields.status,
        });
      }
      setError(
        e instanceof ApiError
          ? e.message
          : "Could not save. Your changes are still in the form.",
      );
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }
  async function retryImages() {
    if (!post || !selected.length || lock.current) return;
    lock.current = true;
    setBusy(true);
    setImageError("");
    try {
      // A failed response can arrive after the API has already saved the files.
      const latest = await findOwnedPost(post.id);
      if (!latest) {
        setImageError("Your saved post could not be found.");
        return;
      }
      const previousIds = new Set(post.images.map((image) => image.id));
      if (
        latest.images.length !== previousIds.size ||
        latest.images.some((image) => !previousIds.has(image.id))
      ) {
        setPost(latest);
        setSelected([]);
        setUploadFailed(false);
        setNotice(
          "Saved images have changed. Review them below and select any missing files.",
        );
        return;
      }
      const validation = validateImages(selected, latest.images.length);
      if (validation) {
        setImageError(validation);
        return;
      }
      if (await upload(latest)) {
        setNotice("Images saved.");
        if (!initial) router.replace(`/account/blog/${post.id}/edit`);
      }
    } catch (error) {
      setImageError(
        error instanceof ApiError
          ? error.message
          : "Unable to check your saved images. Try again.",
      );
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }
  async function removeSaved() {
    if (!post || !pendingImage || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await blog.removeImage(post.id, pendingImage.id);
      setPost({
        ...post,
        images: post.images.filter((i) => i.id !== pendingImage.id),
      });
      setPendingImage(null);
      setNotice("Image removed.");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Unable to remove image.");
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }
  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void save(currentStatus);
  }
  return (
    <div className="blog-stack">
      <Link className="text-link" href="/account/blog">
        ← My posts
      </Link>
      <div>
        <span className="section-kicker">STORY EDITOR</span>
        <h2>{post ? "Edit your story" : "Write a story"}</h2>
        <p>
          Current status:{" "}
          {currentStatus === "DRAFT"
            ? "Draft — only you can access this"
            : post?.hidden
              ? "Hidden by a moderator — it no longer appears publicly"
              : "Published — public visibility also depends on moderation"}
        </p>
      </div>
      <form className="blog-stack" onSubmit={onSubmit} noValidate>
        <FormField
          label="Title"
          value={title}
          onChange={(e) => updateField("title", e.target.value)}
          maxLength={150}
          error={errors.title}
          disabled={busy || needsImageReview}
        />
        <div className="field">
          <label htmlFor="blog-body">Story</label>
          <textarea
            id="blog-body"
            className="blog-editor-body"
            value={body}
            onChange={(e) => updateField("body", e.target.value)}
            maxLength={30000}
            disabled={busy || needsImageReview}
            aria-invalid={!!errors.body}
            aria-describedby={errors.body ? "body-error" : undefined}
          />
          {errors.body && (
            <span id="body-error" className="field-error" role="alert">
              {errors.body}
            </span>
          )}
        </div>
        <FormField
          label="Tags (comma separated)"
          value={tags}
          onChange={(e) => updateField("tags", e.target.value)}
          error={errors.tags}
          hint="Up to 5 tags, 30 characters each."
          disabled={busy || needsImageReview}
        />
        <fieldset className="blog-card">
          <legend>Story images</legend>
          <p>
            JPG or PNG, up to 5 MB each.{" "}
            {(post?.images.length ?? 0) + selected.length} of {MAX_IMAGES}{" "}
            images selected or saved.
          </p>
          {post?.images.length ? (
            <>
              <h3>Saved images</h3>
              {post.status === "DRAFT" && (
                <p>
                  Saved draft images are private and can only be previewed
                  by you.
                </p>
              )}
              {post.images.map((img) => (
                <div className="blog-image-row" key={img.id}>
                  <SavedImagePreview postId={post.id} image={img} />
                  <span>{img.originalName}</span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setError("");
                      setPendingImage(img);
                    }}
                  >
                    Remove saved image
                  </button>
                </div>
              ))}
            </>
          ) : null}
          <FormField
            label="Select images"
            type="file"
            accept="image/jpeg,image/png"
            multiple
            disabled={
              busy || (post?.images.length ?? 0) + selected.length >= MAX_IMAGES
            }
            onChange={selectFiles}
            error={imageError}
          />
          <div className="blog-media">
            {selected.map((file, index) => (
              <div
                key={`${file.name}-${file.lastModified}-${index}`}
                className="blog-preview"
              >
                <FilePreview file={file} />
                <span>{file.name}</span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setSelected((files) => files.filter((_, i) => i !== index));
                    if (selected.length === 1) setUploadFailed(false);
                    setImageError("");
                  }}
                >
                  Remove selected image
                </button>
              </div>
            ))}
          </div>
          {uploadFailed && selected.length > 0 && (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => void retryImages()}
              >
                Retry images
              </button>
              {post && (
                <p>
                  The post already exists.{" "}
                  <Link
                    className="text-link"
                    href={`/account/blog/${post.id}/edit`}
                  >
                    Open saved post
                  </Link>{" "}
                  if you need to leave; selected files must be reselected after
                  reload.
                </p>
              )}
            </>
          )}
        </fieldset>
        <Notice error>{error}</Notice>
        <Notice>{notice}</Notice>
        <div className="actions">
          <button
            type="button"
            disabled={busy || needsImageReview}
            onClick={() => void save("DRAFT")}
          >
            {busy ? "Saving…" : "Save draft"}
          </button>
          <button
            type="button"
            className="button"
            disabled={busy || needsImageReview}
            onClick={() => void save("PUBLISHED")}
          >
            {busy ? "Saving…" : "Publish"}
          </button>
          <Link className="text-link" href="/account/blog">
            Cancel / My posts
          </Link>
          {post?.status === "PUBLISHED" && (
            <Link
              className="text-link"
              href={`/blog/${post.id}`}
              prefetch={false}
            >
              View published story
            </Link>
          )}
        </div>
      </form>
      {post && (
        <BlogItineraryLink
          post={post}
          onChange={(itinerary) => setPost((p) => (p ? { ...p, itinerary } : p))}
        />
      )}
      {pendingImage && (
        <ConfirmDialog
          title="Remove saved image?"
          busy={busy}
          error={error}
          onCancel={() => setPendingImage(null)}
          onConfirm={() => void removeSaved()}
        >
          <p>This image will be removed from the story.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}
