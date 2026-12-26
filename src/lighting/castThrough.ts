import { DoubleSide } from 'three';
import { cameraProjectionMatrix, cameraWorldMatrix, dot, float, max, normalGeometry, positionGeometry, smoothstep, vec4 } from 'three/tsl';
import type { NodeMaterial } from 'three/webgpu';

/** The least that a side in the sun is sunk into the rock, metres. */
const SUNK = 1.5;
/** Points of a shadow map across the whole of it: a coarser one errs by more metres. */
const ACROSS = 2048;

/**
 * For the thick things of the land. The shadow map only gets the sides that look away from the sun, so that lit rock never
 * shades itself. But then the shade of a hill begins at its far side, on the very wall that lies in it, and whatever stands
 * out of that wall by less than the bias, up to two metres, gets the sun straight through the hill. So here the sides in the
 * sun are drawn as well, sunk along the ray: who is that far behind one of them is in the shade for certain.
 */
export function castThrough(material: NodeMaterial): void {
  // The camera that draws a shadow map stands where the sun does.
  const toSun = cameraWorldMatrix.mul(vec4(0.0, 0.0, 1.0, 0.0)).xyz;
  const across = cameraProjectionMatrix.mul(vec4(1.0, 0.0, 0.0, 0.0)).x;
  const sunk = max(float(SUNK), float((2 / ACROSS) * 5).div(across));
  const lit = smoothstep(0.0, 0.12, dot(normalGeometry, toSun));
  material.castShadowPositionNode = positionGeometry.sub(toSun.mul(sunk.mul(lit)));
  material.shadowSide = DoubleSide;
}
