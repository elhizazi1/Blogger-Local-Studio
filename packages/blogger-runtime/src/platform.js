// Blogger "platform" layer.
//
// Exported Blogger themes do not contain the base markup of their widgets: a theme's
// `<b:includable id="main">` for the Blog widget typically just calls `super.main`, and the real
// markup (post loop, pager, widget titles, collapsible summaries ...) lives inside Blogger.
// This file is a local, approximate re-implementation of that base layer, written in Blogger's own
// XML syntax so it is executed by the same engine and participates in the `super.*` chain:
//
//     platform Common -> platform <type> -> template Common -> template <type> -> widget-local
//
// Anything a theme defines wins over this layer. It reproduces Blogger's documented CSS hooks
// (post-outer-container, post-title, byline, blog-pager, collapsible, ...) and not its hosted
// JavaScript. Extend it freely: it is plain Blogger markup.
import { parseXml } from '../../xml-parser/src/index.js';

const escapeHtml = value => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// English defaults for Blogger's message catalogue (approximate wording). Existing keys of the
// runtime's own catalogue take priority; these only fill the gaps so `data:messages.*` is defined.
export const platformMessages = Object.freeze({
  morePosts: 'Show more posts', blogComment: 'Blog comment', moreEllipsis: 'More…', visitProfile: 'Visit profile',
  blogAuthors: 'Blog authors', popularPostsFromThisBlog: 'Popular posts from this blog', searchThisBlog: 'Search this blog',
  posts: 'Posts', oldest: 'Oldest', older: 'Older', newest: 'Newest', newer: 'Newer', myPhoto: 'My photo',
  deleteComment: 'Delete Comment', comments: 'Comments', labels: 'Labels', archive: 'Blog Archive',
  postAComment: 'Post a Comment', showAll: 'Show all', showLess: 'Show less', showMore: 'Show more',
  home: 'Home', olderPosts: 'Older Posts', newerPosts: 'Newer Posts', search: 'Search', poweredByBlogger: 'Powered by Blogger',
  subscribe: 'Subscribe', menu: 'Menu', close: 'Close', skipToMainContent: 'Skip to main content', reportAbuse: 'Report Abuse',
  postLabelsLabel: 'Labels:', blogPosts: 'Blog posts', noResults: 'No results found', loading: 'Loading...',
  blogArchive: 'Blog Archive', copy: 'Copy', copyToClipboard: 'Copy to clipboard', edit: 'Edit', emailAddress: 'Email address',
  emailPost: 'Email Post', joinTheConversation: 'Join the conversation', keepReading: 'Keep reading', latestPosts: 'Latest posts',
  linkCopiedToClipboard: 'Link copied to clipboard', loadMorePosts: 'Load more posts', noResultsFound: 'No results found',
  ok: 'OK', postLink: 'Post link', shareToOtherApps: 'Share to other apps', theresNothingHere: "There's nothing here!",
  viewAll: 'View all', viewMyCompleteProfile: 'View my complete profile', youMayLikeThesePosts: 'You may like these posts',
  featuredPost: 'Featured post', popularPosts: 'Popular posts', pages: 'Pages', followByEmail: 'Follow by Email',
  followers: 'Followers', getLink: 'Get link', share: 'Share', cancel: 'Cancel', previousPost: 'Previous Post',
  nextPost: 'Next Post', previous: 'Previous', next: 'Next', by: 'By', on: 'on', in: 'in', more: 'More',
  moreLabel: 'More', translate: 'Translate', showingPostsWithLabel: 'Showing posts with the label',
  noMatchingResults: 'No matching results', searchResults: 'Search results', pageNotFound: 'Page not found',
  notFound: 'Not found', noTitle: 'No title', seeMore: 'See more', leaveAComment: 'Leave a comment',
  beTheFirstToComment: 'Be the first to comment', reply: 'Reply', replies: 'Replies',
  hideReplies: 'Hide replies', showReplies: 'Show replies', backToTop: 'Back to top', readingTime: 'Reading time'
});

// Message values behave like strings but also expose `.escaped`, as in Blogger.
export function buildMessages(overrides = {}, ...catalogues) {
  const merged = Object.assign({}, platformMessages, ...catalogues, overrides);
  return Object.fromEntries(Object.entries(merged).map(([key, value]) => {
    if (value && typeof value === 'object') return [key, value];
    const text = String(value ?? '');
    return [key, Object.assign(new String(text), { escaped: escapeHtml(text) })];
  }));
}

const CHEVRON_DOWN = "<svg class='chevron-down' height='24' width='24' viewBox='0 0 24 24' aria-hidden='true'><path d='M7.41 8.59 12 13.17l4.59-4.58L18 10l-6 6-6-6z'/></svg>";
const CHEVRON_UP = "<svg class='chevron-up' height='24' width='24' viewBox='0 0 24 24' aria-hidden='true'><path d='M12 8l-6 6 1.41 1.41L12 10.83l4.59 4.58L18 14z'/></svg>";

const SOURCE = `<b:defaultmarkups>

<b:defaultmarkup type='Common'>
  <b:includable id='main' var='this'>
    <b:if cond='data:renderAsDetails'>
      <summary>
        <div class='collapsible-title'>
          <b:include name='widget-title'/>
          ${CHEVRON_DOWN}
          ${CHEVRON_UP}
        </div>
      </summary>
    <b:else/>
      <b:include name='widget-title'/>
    </b:if>
    <b:include name='content'/>
  </b:includable>
  <b:includable id='widget-title'>
    <b:with value='data:title ?: data:defaultTitle' var='shownTitle'>
      <b:if cond='data:shownTitle'>
        <b:if cond='data:layoutsVersion lt 3'>
          <h2 class='title'><data:shownTitle/></h2>
        <b:else/>
          <h3 class='title'><data:shownTitle/></h3>
        </b:if>
      </b:if>
    </b:with>
  </b:includable>
  <b:includable id='content'>
    <div class='widget-content'><data:content/></div>
  </b:includable>
  <b:includable id='postSnippet' var='post'>
    <div class='post-snippet snippet-container r-snippet-container'>
      <b:class cond='data:snippetPrefix' expr:name='data:snippetPrefix + "-snippet"'/>
      <div class='snippet-item r-snippetized'><data:post.snippet/></div>
      <div class='snippet-fade r-snippet-fade hidden'></div>
    </div>
  </b:includable>
  <b:includable id='snippetedPostTitle'>
    <h3 class='post-title'>
      <a expr:href='data:post.url'><data:post.title/></a>
    </h3>
  </b:includable>
  <b:includable id='snippetedPostByline'>
    <b:include name='headerByline'/>
  </b:includable>
  <b:includable id='snippetedPosts'>
    <b:loop values='data:posts' var='post'>
      <article class='post'>
        <b:include name='snippetedPostContent'/>
      </article>
    </b:loop>
  </b:includable>
  <b:includable id='snippetedPostContent'>
    <b:include name='snippetedPostTitle'/>
    <b:include name='snippetedPostByline'/>
    <div class='item-content'>
      <b:include cond='data:post' data='post' name='postSnippet'/>
    </div>
  </b:includable>
  <b:includable id='headerByline'>
    <div class='post-header'>
      <div class='post-header-line-1'>
        <span class='byline post-author vcard'>
          <span class='fn'><data:post.author.name/></span>
        </span>
        <span class='byline post-timestamp'>
          <a class='timestamp-link' expr:href='data:post.url' rel='bookmark' title='permanent link'>
            <time class='published' expr:datetime='data:post.timestampISO8601' expr:title='data:post.timestampISO8601'><data:post.date/></time>
          </a>
        </span>
      </div>
    </div>
  </b:includable>
  <b:includable id='headerBylineOverride' var='override'>
    <div class='post-header'>
      <div class='post-header-line-1'>
        <b:include data='data:override.items' name='blsBylineOverrideItems'/>
      </div>
    </div>
  </b:includable>
  <b:includable id='footerBylinesOverride' var='override'>
    <b:loop index='rowIndex' values='data:override.items' var='row'>
      <div expr:class='"post-footer-line post-footer-line-" + (data:rowIndex + 1)'>
        <b:include data='data:row' name='blsBylineOverrideItems'/>
      </div>
    </b:loop>
  </b:includable>
  <b:includable id='blsBylineOverrideItems' var='items'>
    <b:loop values='data:items' var='item'>
      <b:switch var='data:item'>
        <b:case value='author'/>
          <span class='byline post-author vcard'><span class='fn'><data:post.author.name/></span></span>
        <b:case value='timestamp'/>
          <span class='byline post-timestamp'><a class='timestamp-link' expr:href='data:post.url' rel='bookmark'><time class='published' expr:datetime='data:post.timestampISO8601'><data:post.date/></time></a></span>
        <b:case value='labels'/>
          <b:include name='postLabels'/>
        <b:case value='comments'/>
          <b:if cond='data:post.allowComments'>
            <span class='byline post-comment-link'><a class='comment-link' expr:href='data:post.commentsUrl'><data:post.numberOfComments/></a></span>
          </b:if>
        <b:case value='share'/>
          <b:include name='maybeAddShareButtons'/>
      </b:switch>
    </b:loop>
  </b:includable>
  <b:includable id='postLabels'>
    <b:if cond='data:post.hasLabels'>
      <span class='byline post-labels'>
        <span class='byline-label'><data:messages.postLabelsLabel/></span>
        <b:loop values='data:post.labels' var='label'>
          <a expr:href='data:label.url' rel='tag'><data:label.name/></a>
        </b:loop>
      </span>
    </b:if>
  </b:includable>
  <b:includable id='footerBylines'>
    <div class='post-footer-line post-footer-line-1'>
      <b:include name='postLabels'/>
    </div>
  </b:includable>
  <b:includable id='maybeAddShareButtons'>
    <span class='byline post-share-buttons goog-inline-block'>
      <a class='share-button sb-link' expr:href='data:post.sharePostUrl ?: data:post.url' rel='noopener'><data:messages.share/></a>
    </span>
  </b:includable>
  <b:includable id='manageComments'></b:includable>
  <b:includable id='postMetadataJSON' var='post'>
    <b:if cond='data:post.title'>
      <script type='application/ld+json'>{"@context":"https://schema.org","@type":"BlogPosting","headline":"<data:post.title.jsonEscaped/>","url":"<data:post.url.jsonEscaped/>","datePublished":"<data:post.timestampISO8601.jsonEscaped/>","dateModified":"<data:post.lastUpdated.iso8601.jsonEscaped/>","author":{"@type":"Person","name":"<data:post.author.name.jsonEscaped/>"}}</script>
    </b:if>
  </b:includable>
  <b:includable id='responsiveImage'>
    <b:with value='data:image.url ?: data:image' var='resolvedImage'>
      <b:if cond='data:resolvedImage'>
        <img class='responsive-image' expr:src='data:resolvedImage' expr:srcset='data:imageSizes ? sourceSet(data:resolvedImage, data:imageSizes) : null' expr:alt='data:alt ?: ""'/>
      </b:if>
    </b:with>
  </b:includable>
</b:defaultmarkup>

<b:defaultmarkup type='Blog'>
  <b:includable id='main' var='this'>
    <div class='blog-posts hfeed container'>
      <b:loop index='postIndex' values='data:posts' var='post'>
        <b:include data='post' name='postCommentsAndAd'/>
      </b:loop>
    </div>
    <b:include name='postPagination'/>
    <b:include name='feedLinks'/>
  </b:includable>
  <b:includable id='postCommentsAndAd' var='post'>
    <article class='post-outer-container'>
      <div class='post-outer'>
        <b:include data='post' name='post'/>
      </div>
      <b:include cond='data:view.isSingleItem' data='post' name='commentPicker'/>
    </article>
  </b:includable>
  <b:includable id='post' var='post'>
    <div class='post'>
      <b:include data='post' name='postTitle'/>
      <b:include name='headerByline'/>
      <b:if cond='data:view.isSingleItem'>
        <b:include data='post' name='postBody'/>
      <b:else/>
        <b:include data='post' name='postBodySnippet'/>
        <b:include data='post' name='postJumpLink'/>
      </b:if>
      <b:include data='post' name='postFooter'/>
    </div>
  </b:includable>
  <b:includable id='postTitle' var='post'>
    <a expr:name='data:post.id'/>
    <b:if cond='data:post.title'>
      <h3 class='post-title entry-title'>
        <b:if cond='data:post.link or (data:post.url and data:view.url != data:post.url)'>
          <a expr:href='data:post.link ?: data:post.url'><data:post.title/></a>
        <b:else/>
          <data:post.title/>
        </b:if>
      </h3>
    </b:if>
  </b:includable>
  <b:includable id='postBody' var='post'>
    <div class='post-body entry-content float-container' expr:id='"post-body-" + data:post.id'>
      <data:post.body/>
    </div>
  </b:includable>
  <b:includable id='postBodySnippet' var='post'>
    <div class='post-body entry-content' expr:id='"post-snippet-" + data:post.id'>
      <b:include cond='data:post' data='post' name='postSnippet'/>
    </div>
  </b:includable>
  <b:includable id='postJumpLink' var='post'>
    <div class='jump-link'>
      <a expr:href='data:post.url' expr:title='data:post.title'><data:blog.jumpLinkMessage/></a>
    </div>
  </b:includable>
  <b:includable id='postFooter' var='post'>
    <div class='post-footer'>
      <b:include name='footerBylines'/>
    </div>
  </b:includable>
  <b:includable id='postFooterAuthorProfile' var='post'>
    <b:if cond='data:post.author.name'>
      <div class='author-profile' itemprop='author' itemscope='itemscope' itemtype='http://schema.org/Person'>
        <b:if cond='data:post.author.authorPhoto.image'>
          <img class='author-image' expr:alt='data:post.author.name' expr:src='data:post.author.authorPhoto.image'/>
        </b:if>
        <div>
          <a class='g-profile' expr:href='data:post.author.profileUrl ?: "#"' rel='author'><span itemprop='name'><data:post.author.name/></span></a>
          <b:if cond='data:post.author.aboutMe'><p><data:post.author.aboutMe/></p></b:if>
        </div>
      </div>
    </b:if>
  </b:includable>
  <b:includable id='commentsLink'>
    <a class='comment-link' expr:href='data:post.url fragment "comments"'>
      <span class='num_comments'><data:post.numberOfComments/> <data:messages.comments/></span>
    </a>
  </b:includable>
  <b:includable id='commentPicker' var='post'>
    <b:include data='post' name='comments'/>
  </b:includable>
  <b:includable id='comments' var='post'>
    <section class='comments' expr:data-num-comments='data:post.numberOfComments' id='comments'>
      <b:if cond='data:post.allowComments'>
        <h3 class='title'><data:messages.comments/> (<data:post.numberOfComments/>)</h3>
        <div class='comments-content'>
          <b:loop values='data:post.comments where (c => not c.inReplyTo or c.inReplyTo == "0")' var='comment'>
            <article class='comment' expr:id='"c" + data:comment.id'>
              <div class='comment-header'>
                <b:if cond='data:comment.author.avatarUrl'><img class='avatar-image' expr:alt='data:comment.author.name' expr:src='data:comment.author.avatarUrl'/></b:if>
                <span class='comment-author'><data:comment.author.name/></span>
                <b:if cond='data:comment.published'><time class='comment-timestamp' expr:datetime='data:comment.published'><data:comment.published/></time></b:if>
              </div>
              <div class='comment-body'><data:comment.body/></div>
              <b:with value='data:post.comments where (r => r.inReplyTo == data:comment.id)' var='replies'>
                <b:if cond='data:replies'>
                  <ol class='comment-replies'>
                    <b:loop values='data:replies' var='reply'>
                      <li class='comment comment-reply' expr:id='"c" + data:reply.id'>
                        <div class='comment-header'>
                          <span class='comment-author'><data:reply.author.name/></span>
                          <b:if cond='data:reply.published'><time class='comment-timestamp' expr:datetime='data:reply.published'><data:reply.published/></time></b:if>
                        </div>
                        <div class='comment-body'><data:reply.body/></div>
                      </li>
                    </b:loop>
                  </ol>
                </b:if>
              </b:with>
            </article>
          </b:loop>
        </div>
      </b:if>
    </section>
  </b:includable>
  <b:includable id='postPagination'>
    <div class='blog-pager' id='blog-pager'>
      <b:include cond='data:newerPageUrl' name='previousPageLink'/>
      <b:include cond='data:olderPageUrl' name='nextPageLink'/>
      <b:include cond='data:view.url != data:blog.homepageUrl' name='homePageLink'/>
    </div>
  </b:includable>
  <b:includable id='previousPageLink'>
    <a class='blog-pager-newer-link' expr:href='data:newerPageUrl' expr:title='data:messages.newerPosts'><data:messages.newerPosts/></a>
  </b:includable>
  <b:includable id='nextPageLink'>
    <a class='blog-pager-older-link' expr:href='data:olderPageUrl' expr:title='data:messages.olderPosts'><data:messages.olderPosts/></a>
  </b:includable>
  <b:includable id='homePageLink'>
    <a class='home-link' expr:href='data:blog.homepageUrl'><data:messages.home/></a>
  </b:includable>
  <b:includable id='feedLinks'></b:includable>
</b:defaultmarkup>

<b:defaultmarkup type='FeaturedPost'>
  <b:includable id='snippetedPostThumbnail'>
    <div class='item-thumbnail'>
      <a expr:href='data:post.url'><img expr:alt='data:post.title' expr:src='data:post.featuredImage'/></a>
    </div>
  </b:includable>
  <b:includable id='main' var='this'>
    <b:include name='widget-title'/>
    <div class='widget-content'>
      <b:loop values='data:posts' var='post'>
        <article class='post'>
          <b:include name='snippetedPostContent'/>
        </article>
      </b:loop>
    </div>
  </b:includable>
</b:defaultmarkup>

<b:defaultmarkup type='PopularPosts'>
  <b:includable id='snippetedPostThumbnail'>
    <div class='item-thumbnail'>
      <a expr:href='data:post.url'><img expr:alt='data:post.title' expr:src='data:post.featuredImage'/></a>
    </div>
  </b:includable>
  <b:includable id='main' var='this'>
    <b:include name='widget-title'/>
    <div class='widget-content popular-posts'>
      <ul>
        <b:loop values='data:posts' var='post'>
          <li><b:include name='snippetedPostContent'/></li>
        </b:loop>
      </ul>
    </div>
  </b:includable>
</b:defaultmarkup>

<b:defaultmarkup type='Label'>
  <b:includable id='content'>
    <div class='widget-content'>
      <b:include cond='data:this.display == "cloud"' name='cloud'/>
      <b:include cond='data:this.display != "cloud"' name='list'/>
    </div>
  </b:includable>
  <b:includable id='list'>
    <ul>
      <b:loop values='data:items ?: data:this.labels' var='label'>
        <li>
          <a class='label-name' expr:href='data:label.url'><data:label.name/></a>
          <b:if cond='data:this.showFreqNumbers'><span class='label-count' dir='ltr'>(<data:label.count/>)</span></b:if>
        </li>
      </b:loop>
    </ul>
  </b:includable>
  <b:includable id='cloud'>
    <div class='cloud-label-widget-content'>
      <b:loop values='data:items ?: data:this.labels' var='label'>
        <span expr:class='"label-size label-size-" + (data:label.cssSize ?: 1)'>
          <a class='label-name' expr:href='data:label.url'><data:label.name/></a>
          <b:if cond='data:this.showFreqNumbers'><span class='label-count' dir='ltr'>(<data:label.count/>)</span></b:if>
        </span>
      </b:loop>
    </div>
  </b:includable>
</b:defaultmarkup>

<b:defaultmarkup type='BlogArchive'>
  <b:includable id='content'>
    <div class='widget-content'>
      <div id='ArchiveList'>
        <b:switch var='data:this.style'>
          <b:case value='HIERARCHY'/><b:include name='hierarchy'/>
          <b:case value='MENU'/><b:include name='menu'/>
          <b:default/><b:include name='flat'/>
        </b:switch>
      </div>
    </div>
  </b:includable>
  <b:includable id='flat'>
    <ul class='flat'>
      <b:loop values='data:items ?: data:this.data' var='entry'>
        <li class='archivedate'>
          <a class='post-count-link' expr:href='data:entry.url'><data:entry.name/></a>
          <span class='post-count' dir='ltr'>(<data:entry.count/>)</span>
        </li>
      </b:loop>
    </ul>
  </b:includable>
  <b:includable id='menu'>
    <select class='archive-menu' data-bls-archive-menu='true' expr:aria-label='data:title ?: data:messages.archive'>
      <option value=''><data:messages.archive/></option>
      <b:loop values='data:this.data' var='entry'><option expr:value='data:entry.url'><data:entry.name/> (<data:entry.count/>)</option></b:loop>
    </select>
  </b:includable>
  <b:includable id='hierarchy'><b:include name='blsArchiveTree'/></b:includable>
  <b:includable id='blsArchiveTree'>
    <ul class='hierarchy'>
      <b:loop values='data:items ?: data:this.data' var='entry'>
        <li class='archivedate'>
          <details>
            <summary><a class='post-count-link' expr:href='data:entry.url'><data:entry.name/></a> <span class='post-count' dir='ltr'>(<data:entry.count/>)</span></summary>
            <b:if cond='data:entry.data'><b:with var='items' value='data:entry.data'><b:include name='blsArchiveTree'/></b:with></b:if>
            <b:if cond='data:entry.posts'><ul class='posts'><b:loop values='data:entry.posts' var='post'><li><a expr:href='data:post.url'><data:post.title/></a></li></b:loop></ul></b:if>
          </details>
        </li>
      </b:loop>
    </ul>
  </b:includable>
</b:defaultmarkup>

<b:defaultmarkup type='PageList'>
  <b:includable id='content'>
    <nav class='widget-content' expr:aria-label='data:title ?: data:messages.pages'><b:include name='pageList'/></nav>
  </b:includable>
  <b:includable id='pageList'>
    <ul><b:class cond='data:pageListClass' expr:name='data:pageListClass'/><b:loop values='data:links' var='link'><b:include name='pageLink'/></b:loop></ul>
  </b:includable>
  <b:includable id='pageLink'>
    <li><b:class cond='data:link.isCurrentPage' name='selected'/><a expr:href='data:link.href' expr:aria-current='data:link.isCurrentPage ? "page" : null'><data:link.title/></a></li>
  </b:includable>
</b:defaultmarkup>

<b:defaultmarkup type='Header'>
  <b:includable id='title'>
    <h1><a expr:href='data:blog.homepageUrl'><data:title/></a></h1>
  </b:includable>
  <b:includable id='description'><b:if cond='data:description'><p><data:description/></p></b:if></b:includable>
  <b:includable id='image'><b:if cond='data:sourceUrl'><a class='header-image-wrapper' expr:href='data:blog.homepageUrl'><img expr:alt='data:title' expr:src='data:sourceUrl'/></a></b:if></b:includable>
  <b:includable id='behindImageStyle'></b:includable>
  <b:includable id='content'>
    <div class='header-widget'>
      <b:include name='title'/>
      <b:include name='description'/>
      <b:include name='image'/>
    </div>
  </b:includable>
</b:defaultmarkup>

<b:defaultmarkup type='LinkList'>
  <b:includable id='content'>
    <div class='widget-content'>
      <ul>
        <b:loop values='data:links' var='link'>
          <li><a expr:href='data:link.target'><data:link.name/></a></li>
        </b:loop>
      </ul>
    </div>
  </b:includable>
</b:defaultmarkup>

<b:defaultmarkup type='TextList'>
  <b:includable id='content'>
    <div class='widget-content'>
      <ul>
        <b:loop values='data:items' var='item'>
          <li><data:item/></li>
        </b:loop>
      </ul>
    </div>
  </b:includable>
</b:defaultmarkup>

<b:defaultmarkup type='Image'>
  <b:includable id='content'>
    <div class='widget-content'>
      <b:if cond='data:sourceUrl'>
        <b:tag cond='data:link' expr:href='data:link' name='a'>
          <img expr:alt='data:title ?: ""' expr:height='data:height' expr:src='data:sourceUrl' expr:width='data:width'/>
        </b:tag>
      </b:if>
      <b:if cond='data:caption'><span class='caption'><data:caption/></span></b:if>
    </div>
  </b:includable>
</b:defaultmarkup>

<b:defaultmarkup type='Profile'>
  <b:includable id='content'>
    <div class='widget-content'>
      <dl class='profile-datablock'>
        <dt class='profile-data'>
          <a class='profile-name-link' expr:href='data:userUrl' rel='author'><data:displayname/></a>
        </dt>
        <b:if cond='data:location'><dd class='profile-data location'><data:location/></dd></b:if>
        <b:if cond='data:aboutme'><dd class='profile-textblock'><data:aboutme/></dd></b:if>
      </dl>
    </div>
  </b:includable>
</b:defaultmarkup>

<b:defaultmarkup type='BlogSearch'>
  <b:includable id='content'>
    <div class='widget-content' role='search'>
      <form expr:action='data:blog.searchUrl' method='get' target='_top'>
        <input autocomplete='off' class='search-input' expr:aria-label='data:messages.searchThisBlog' expr:placeholder='data:messages.searchThisBlog' expr:value='data:view.search.query' name='q' type='search'/>
        <input class='search-action' expr:value='data:messages.search' type='submit'/>
      </form>
    </div>
  </b:includable>
</b:defaultmarkup>

<b:defaultmarkup type='Attribution'>
  <b:includable id='content'>
    <div class='widget-content'>
      <b:if cond='data:copyright'><div class='copyright'><data:copyright/></div></b:if>
      <div class='blogger'><data:messages.poweredByBlogger/></div>
    </div>
  </b:includable>
</b:defaultmarkup>

</b:defaultmarkups>`;

let cache = null;
// type ("Common", "Blog", "Blog,FeaturedPost" ...) -> Map(includable id -> parsed node)
export function platformMarkups() {
  if (cache) return cache;
  const markups = new Map();
  (function walk(node) {
    if (node.name === 'b:defaultmarkup') {
      const type = node.attributes.type || '';
      const definitions = markups.get(type) || new Map();
      for (const child of node.children) if (child.name === 'b:includable' && child.attributes.id) definitions.set(child.attributes.id, child);
      markups.set(type, definitions);
    }
    for (const child of node.children || []) walk(child);
  })(parseXml(SOURCE));
  return (cache = markups);
}

// Build Blogger v3 `allBylineItems` map respecting widget settings (enabled unless explicitly 'false').
export function buildAllBylineItems(settings = {}) {
  const on = (key, fallback = true) => settings[key] !== undefined ? settings[key] !== 'false' : fallback;
  const items = {};
  if (on('showAuthor', true)) items.author = { name: 'author', label: settings.bylineAuthorLabel || 'By' };
  if (on('showTimestamp', true)) items.timestamp = { name: 'timestamp', label: settings.bylineTimestampLabel || '' };
  if (on('showCommentLink', true)) items.comments = { name: 'comments', label: settings.bylineCommentLabel || 'Comments' };
  if (on('showLabels', true)) items.labels = { name: 'labels', label: settings.bylineLabelLabel || 'Labels:' };
  if (on('showShareButtons', true)) items.share = { name: 'share', label: settings.bylineShareLabel || 'Share' };
  if (on('showIcons', true)) items.icons = { name: 'icons', label: '' };
  if (on('showLocation', false)) items.location = { name: 'location', label: settings.bylineLocationLabel || 'Location:' };
  if (on('showReactions', false)) items.reactions = { name: 'reactions', label: settings.bylineReactionsLabel || 'Reactions:' };
  if (on('showBacklinks', false)) items.backlinks = { name: 'backlinks', label: settings.bylineBacklinksLabel || 'Links to this post' };
  return items;
}

// Per-type mock data Blogger itself would supply to a widget (fixture data and widget settings win).
export function widgetDefaults(type, scope, settings, widgetCount = {}) {
  const posts = Array.isArray(scope.allPosts) ? scope.allPosts : Array.isArray(scope.posts) ? scope.posts : [];
  const postDisplay = { showTitle: true, showSnippet: true, showFeaturedImage: false };
  switch (type) {
    case 'Blog': {
      const on = (key, fallback = true) => settings[key] !== undefined ? settings[key] !== 'false' : fallback;
      const allBylineItems = buildAllBylineItems(settings);
      return {
        ...(scope.pagination || {}),
        numPosts: Array.isArray(scope.posts) ? scope.posts.length : 0,
        allBylineItems,
        showAuthor: on('showAuthor', true),
        showAuthorProfile: on('showAuthorProfile', true),
        showTimestamp: on('showTimestamp', true),
        showCommentLink: on('showCommentLink', true),
        showLabels: on('showLabels', true),
        showShareButtons: on('showShareButtons', true),
        authorLabel: settings.bylineAuthorLabel || 'By',
        commentLabel: settings.bylineCommentLabel || 'Comments',
        shareLabel: settings.bylineShareLabel || 'Share',
        postLabelsLabel: settings.bylineLabelLabel || 'Labels:',
        timestampLabel: settings.bylineTimestampLabel || ''
      };
    }
    case 'Label': {
      // Blogger stores LIST/CLOUD in the settings but exposes `data:display` in lower case.
      let labels = [...(scope.labels || [])];
      const selected = String(settings.selectedLabelsList || '').split(',').map(x => x.trim()).filter(Boolean);
      if (settings.showType === 'SELECTED' && selected.length) labels = labels.filter(l => selected.includes(l.name));
      if (settings.sorting === 'FREQUENCY') labels.sort((a, b) => b.count - a.count);
      else if (settings.sorting === 'ALPHA') labels.sort((a, b) => String(a.name).localeCompare(String(b.name)));
      return { display: String(settings.display || 'list').toLowerCase(), showFreqNumbers: settings.showFreqNumbers === 'true', labels };
    }
    case 'BlogArchive': {
      const rawStyle = String(settings.style || 'HIERARCHY').toUpperCase();
      const style = rawStyle === 'LIST' ? 'FLAT' : rawStyle;
      const raw = style === 'HIERARCHY' ? scope.archiveHierarchy ?? scope.archive ?? [] : scope.archive ?? [];
      const data = raw.map(({posts, data: children, ...item}) => ({
        ...item,
        ...(children ? {data:children.map(({posts,...unit})=>({...unit,...(settings.showPosts !== 'false' && posts ? {posts} : {})}))} : {}),
        ...(style === 'HIERARCHY' && settings.showPosts !== 'false' && posts ? {posts} : {})
      }));
      return { style, data };
    }
    case 'PopularPosts': return { posts: posts.slice(0, Number(settings.numItemsToShow ?? settings.numItemsToDisplay) || 5), postDisplay: { showTitle: true, showSnippet: settings.showSnippets !== 'false', showFeaturedImage: settings.showThumbnails === 'true' } };
    case 'FeaturedPost': return { posts: posts.slice(0, 1), postId: posts[0]?.id, postDisplay: { showTitle: settings.showPostTitle !== 'false', showSnippet: settings.showSnippet !== 'false', showFeaturedImage: settings.showFirstImage !== 'false' } };
    case 'HTML': return settings.content !== undefined ? { content: settings.content } : {};
    case 'Text': return settings.text !== undefined ? { content: settings.text } : {};
    case 'BlogSearch': return { action: scope.blog?.searchUrl || '/search', query: scope.blog?.searchQuery || '' };
    case 'Attribution': return { copyright: settings.copyright || scope.blog?.title || '', bloggerUrl: '#' };
    case 'LinkList': {
      // Blogger stores a link list as numbered `text-N` (name) / `link-N` (target) settings.
      const indices = Object.keys(settings).map(key => /^text-(\d+)$/.exec(key)?.[1]).filter(Boolean).map(Number).sort((a, b) => a - b);
      const links = indices.map(index => ({ name: settings[`text-${index}`], target: settings[`link-${index}`] ?? '' }));
      if (settings.sorting === 'ALPHA') links.sort((a, b) => a.name.localeCompare(b.name));
      if (settings.sorting === 'REVERSE_ALPHA') links.sort((a, b) => b.name.localeCompare(a.name));
      return { links };
    }
    case 'TextList': {
      const indices = Object.keys(settings).map(key => /^item-(\d+)$/.exec(key)?.[1]).filter(Boolean).map(Number).sort((a, b) => a - b);
      const items = indices.map(index => settings[`item-${index}`]);
      if (settings.sorting === 'ALPHA') items.sort((a, b) => a.localeCompare(b));
      if (settings.sorting === 'REVERSE_ALPHA') items.sort((a, b) => b.localeCompare(a));
      return { items };
    }
    case 'Image': {
      const w = Number(settings.displayWidth) || 0, h = Number(settings.displayHeight) || 0;
      // Blogger's stock sample images live on googleusercontent and cannot load offline: serve a local stand-in of the same ratio.
      const local = url => {
        if (!/^https?:\/\/blogger\.googleusercontent\.com\/img\/b\/R29vZ2xl\//.test(url || '')) return url;
        const seed = [...url].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % 6;
        const ratio = w && h ? `?ratio=${w}:${h}` : '';
        return `${String(scope.blog?.homepageUrl || scope.blog?.url || '').replace(/\/+$/, '')}/__studio/placeholder/${seed}.svg${ratio}`;
      };
      return {
      sourceUrl: local(settings.sourceUrl || settings.displayUrl || ''), image: local(settings.displayUrl || settings.sourceUrl || ''), link: settings.link || '', caption: settings.caption || '',
      width: Number(settings.displayWidth) || undefined, height: Number(settings.displayHeight) || undefined, shrinkToFit: settings.shrinkToFit === 'true'
    }; }
    case 'PageList': {
      let stored = {};
      try { stored = JSON.parse(settings.pageListJson || '{}') || {}; } catch { /* fall back to local page data */ }
      const rows = Object.values(stored).filter(row => row && typeof row.href === 'string' && row.href.trim());
      const fromPages = (scope.pages || []).filter(page => typeof page.url === 'string' && page.url.startsWith('/p/')).map(page=>({title:page.title,href:page.url}));
      const current = scope.view?.url || '/';
      const localKey = value => value.replace(/\/+$/, '').replace(/\.html$/i,'') || '/';
      const links = (rows.length ? rows.sort((a, b) => (a.position ?? 0) - (b.position ?? 0)) : fromPages).map(page => ({
        title:page.title || page.href, href:page.href,
        isCurrentPage: page.href.startsWith('/') && !page.href.startsWith('//') && localKey(page.href) === localKey(current)
      }));
      if (settings.homeTitle && !links.some(item=>item.href==='/' || item.href===scope.blog?.homepageUrl)) {
        links.unshift({ title: settings.homeTitle, href: scope.blog?.homepageUrl || '/', isCurrentPage: Boolean(scope.view?.isHomepage) });
      }
      return { links };
    }
    case 'Profile': {
      const displayname = scope.blog?.authorName || 'Local Author';
      return {
        team: false,
        displayname,
        aboutme: scope.blog?.description || '',
        userUrl: '#',
        location: '',
        photo: { url: '', width: 80, height: 80 },
        authorPhoto: { image: '', url: '' },
        authors: [{ displayname, userUrl: '#', aboutme: '' }]
      };
    }
    default: return {};
  }
}
