<script>
  let items = $state([3, 1, 2]);
  const sort = () => (items = items.toSorted((a, b) => a - b));
</script>

<button onclick={sort}>{items.join(',')}</button>
