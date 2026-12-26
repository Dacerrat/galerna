/**
 * How long the graphics chip takes over each pass of one picture. Wraps WebGPU, so it has to be called before the device
 * is made. Chips without timestamps give nothing.
 */
export interface Pass {
  name: string;
  ms: number;
  tris: number;
}

const MOST = 1024;
/** The types of WebGPU that come with TypeScript leave these numbers out. */
const [MAP_READ, COPY_SRC, COPY_DST, QUERY_RESOLVE, READ] = [0x1, 0x4, 0x8, 0x200, 0x1];

export function watchPasses(): { device: () => GPUDevice | null; begin(): void; end(): Promise<Pass[]>; bytes(): number } {
  let device: GPUDevice | null = null;
  let query: GPUQuerySet | null = null;
  let on = false;
  let passes: Pass[] = [];
  let bytes = 0;
  const passOf = new WeakMap<object, Pass>();
  const nameOf = new WeakMap<object, string>();
  const targetOf = new WeakMap<object, string>();

  const request = GPUAdapter.prototype.requestDevice;
  GPUAdapter.prototype.requestDevice = async function (desc = {}) {
    const features = new Set(desc.requiredFeatures ?? []);
    if (this.features.has('timestamp-query')) features.add('timestamp-query');
    const made = await request.call(this, { ...desc, requiredFeatures: [...features] });
    device = made;
    if (made.features.has('timestamp-query')) query = made.createQuerySet({ type: 'timestamp', count: MOST * 2 });
    return made;
  };

  const proto = GPUDevice.prototype as unknown as Record<string, (d: GPUObjectDescriptorBase) => object>;
  for (const k of ['createRenderPipeline', 'createComputePipeline', 'createRenderPipelineAsync', 'createComputePipelineAsync']) {
    const make = proto[k];
    proto[k] = function (d) {
      const r = make.call(this, d);
      const tag = <T extends object>(p: T): T => (nameOf.set(p, (d.label || '?').replace(/_\d+$/, '')), p);
      return r instanceof Promise ? r.then(tag) : tag(r);
    };
  }
  const makeBuffer = GPUDevice.prototype.createBuffer;
  GPUDevice.prototype.createBuffer = function (d) {
    bytes += d.size;
    return makeBuffer.call(this, d);
  };
  const makeTexture = GPUDevice.prototype.createTexture;
  GPUDevice.prototype.createTexture = function (d) {
    const t = makeTexture.call(this, d);
    const texel = /32float|depth|rg16|rg11|8unorm/.test(t.format) && !/rgba32/.test(t.format) ? 4 : /rgba32/.test(t.format) ? 16 : 8;
    bytes += t.width * t.height * t.depthOrArrayLayers * t.sampleCount * texel * (t.mipLevelCount > 1 ? 1.33 : 1);
    return t;
  };
  const view = GPUTexture.prototype.createView;
  GPUTexture.prototype.createView = function (d) {
    const v = view.call(this, d);
    const mip = d?.baseMipLevel ?? 0;
    targetOf.set(v, `${Math.max(1, this.width >> mip)}×${Math.max(1, this.height >> mip)}`);
    return v;
  };

  const open = (name: string): { pass: Pass; stamps: GPURenderPassTimestampWrites } | null => {
    if (!on || !query || passes.length >= MOST) return null;
    const pass = { name, ms: 0, tris: 0 };
    const i = passes.push(pass) - 1;
    return { pass, stamps: { querySet: query, beginningOfPassWriteIndex: i * 2, endOfPassWriteIndex: i * 2 + 1 } };
  };
  const { beginRenderPass, beginComputePass } = GPUCommandEncoder.prototype;
  GPUCommandEncoder.prototype.beginRenderPass = function (desc) {
    const [colour] = [...desc.colorAttachments].filter(Boolean);
    const target = colour?.view ?? desc.depthStencilAttachment?.view;
    const o = open(`${colour ? 'imagen' : 'sombra'} ${(target && targetOf.get(target)) ?? ''}`);
    if (!o) return beginRenderPass.call(this, desc);
    const { label, colorAttachments, depthStencilAttachment, occlusionQuerySet } = desc;
    const d: GPURenderPassDescriptor = { label: label ?? '', colorAttachments, timestampWrites: o.stamps };
    if (depthStencilAttachment) d.depthStencilAttachment = depthStencilAttachment;
    if (occlusionQuerySet) d.occlusionQuerySet = occlusionQuerySet;
    const e = beginRenderPass.call(this, d);
    passOf.set(e, o.pass);
    return e;
  };
  GPUCommandEncoder.prototype.beginComputePass = function (desc) {
    const o = open('cálculo');
    if (!o) return beginComputePass.call(this, desc);
    const e = beginComputePass.call(this, { label: desc?.label ?? '', timestampWrites: o.stamps });
    passOf.set(e, o.pass);
    return e;
  };
  for (const P of [GPURenderPassEncoder, GPUComputePassEncoder] as { prototype: { setPipeline(p: object): undefined } }[]) {
    const set = P.prototype.setPipeline;
    P.prototype.setPipeline = function (p) {
      const pass = on && passOf.get(this);
      const name = nameOf.get(p);
      if (pass && name && !pass.name.includes('·')) pass.name += ` · ${name}`;
      return set.call(this, p);
    };
  }
  const { draw, drawIndexed } = GPURenderPassEncoder.prototype;
  GPURenderPassEncoder.prototype.draw = function (n, copies = 1, ...rest) {
    const pass = on && passOf.get(this);
    if (pass) pass.tris += (n / 3) * copies;
    return draw.call(this, n, copies, ...rest);
  };
  GPURenderPassEncoder.prototype.drawIndexed = function (n, copies = 1, ...rest) {
    const pass = on && passOf.get(this);
    if (pass) pass.tris += (n / 3) * copies;
    return drawIndexed.call(this, n, copies, ...rest);
  };

  return {
    device: () => device,
    bytes: () => bytes,
    begin: () => {
      passes = [];
      on = true;
    },
    end: async () => {
      on = false;
      const seen = passes;
      if (!device || !query || seen.length === 0) return [];
      const size = seen.length * 16;
      const sums = device.createBuffer({ size, usage: QUERY_RESOLVE | COPY_SRC });
      const back = device.createBuffer({ size, usage: COPY_DST | MAP_READ });
      const e = device.createCommandEncoder();
      e.resolveQuerySet(query, 0, seen.length * 2, sums, 0);
      e.copyBufferToBuffer(sums, 0, back, 0, size);
      device.queue.submit([e.finish()]);
      await back.mapAsync(READ);
      const t = new BigUint64Array(back.getMappedRange());
      seen.forEach((p, i) => (p.ms = Math.max(0, Number(t[i * 2 + 1] - t[i * 2]) / 1e6)));
      back.destroy();
      sums.destroy();
      const by = new Map<string, Pass>();
      for (const p of seen) {
        const sum = by.get(p.name);
        if (sum) (sum.ms += p.ms), (sum.tris += p.tris);
        else by.set(p.name, { ...p });
      }
      return [...by.values()].sort((a, b) => b.ms - a.ms);
    },
  };
}
