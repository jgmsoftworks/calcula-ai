import type { ReceitaFormData, AlterarReceitaForm } from '@/types/receitas';
import { localizeText } from '@/i18n/localizeText';
import { useTranslation as usePortugalTranslation } from 'react-i18next';
import { useState, useEffect, lazy, Suspense } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { NumericInputPtBr } from '@/components/ui/numeric-input-ptbr';
import { TemperatureInput } from '@/components/ui/temperature-input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Camera, Plus, Trash2, Loader2, Edit } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { validateImageFile } from '@/lib/uploadValidation';
import type { ReceitaCompleta } from '@/types/receitas';

const ImageCropperModal = lazy(() => import('@/components/ui/image-cropper-modal').then(m => ({ default: m.ImageCropperModal })));

interface TempPasso {
  id: string;
  ordem: number;
  descricao: string;
}

interface GeralTabProps {
  receita: ReceitaCompleta | null;
  formData: ReceitaFormData;
  onFormChange: AlterarReceitaForm;
  onUpdate: () => void;
  onTabChange?: (tab: string) => void;
  mode?: 'create' | 'edit';
  tempPassos?: TempPasso[];
  onAddPassoTemp?: (descricao: string) => void;
  onRemovePassoTemp?: (id: string) => void;
}

export function GeralTab({ 
  receita, 
  formData, 
  onFormChange, 
  onUpdate, 
  onTabChange,
  mode = 'edit',
  tempPassos = [],
  onAddPassoTemp,
  onRemovePassoTemp 
}: GeralTabProps) {
  usePortugalTranslation();
  const [novoPasso, setNovoPasso] = useState('');
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [markupInfo, setMarkupInfo] = useState<ReceitaCompleta['markup']>(null);
  const [editandoPasso, setEditandoPasso] = useState<string | null>(null);
  const [textoEdicao, setTextoEdicao] = useState('');
  const [cropperOpen, setCropperOpen] = useState(false);
  const [imageToCrop, setImageToCrop] = useState<string | null>(null);

  useEffect(() => {
    const loadMarkupInfo = async () => {
      if (!formData.markup_id) {
        setMarkupInfo(null);
        return;
      }
      if (receita?.markup?.id === formData.markup_id) {
        setMarkupInfo(receita.markup);
        return;
      }

      try {
        const { data, error } = await supabase
          .from('markups')
          .select('id, nome, tipo')
          .eq('id', formData.markup_id)
          .maybeSingle();

        if (error) throw error;
        setMarkupInfo(data);
      } catch (error) {
        console.error('Erro ao carregar markup:', error);
      }
    };

    loadMarkupInfo();
  }, [formData.markup_id, receita?.markup]);

  const handleAddPasso = () => {
    if (!novoPasso.trim()) return;
    onAddPassoTemp?.(novoPasso);
    setNovoPasso('');
    toast.success('Passo adicionado');
  };

  const handleRemovePasso = (id: string) => {
    onRemovePassoTemp?.(id);
    toast.success('Passo removido');
  };

  const handleEditPasso = async (id: string) => {
    if (!textoEdicao.trim()) return;

    try {
      const { error } = await supabase
        .from('receita_passos_preparo')
        .update({ descricao: textoEdicao })
        .eq('id', id);

      if (error) throw error;
      toast.success('Passo atualizado');
      setEditandoPasso(null);
      setTextoEdicao('');
      onUpdate();
    } catch (error: unknown) {
      console.error('Erro ao editar passo:', error);
      toast.error('Erro ao editar passo');
    }
  };

  const handleFileSelect = (file: File) => {
    const validation = validateImageFile(file);
    if (!validation.ok) {
      toast.error(validation.error);
      return;
    }
    // Abre o modal de crop com a imagem selecionada
    const imageUrl = URL.createObjectURL(file);
    setImageToCrop(imageUrl);
    setCropperOpen(true);
  };

  const handleCropComplete = async (croppedImageDataUrl: string) => {
    if (!receita) return;
    
    try {
      setUploadingImage(true);
      
      // Obter user_id
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        toast.error('Usuário não autenticado');
        return;
      }
      
      // Converter data URL para Blob
      const response = await fetch(croppedImageDataUrl);
      const blob = await response.blob();
      
      // Upload para Supabase Storage (com user_id no path)
      const fileName = `${user.id}/${receita.id}-${Date.now()}.jpg`;
      const { error: uploadError } = await supabase.storage
        .from('receitas-images')
        .upload(fileName, blob, {
          contentType: 'image/jpeg',
          upsert: true
        });
      
      if (uploadError) throw uploadError;
      
      // Obter URL pública
      const { data: { publicUrl } } = supabase.storage
        .from('receitas-images')
        .getPublicUrl(fileName);
      
      // Atualizar receita no banco
      const { error: updateError } = await supabase
        .from('receitas')
        .update({ imagem_url: publicUrl })
        .eq('id', receita.id);
      
      if (updateError) throw updateError;
      
      setImagePreview(publicUrl);
      toast.success('Imagem atualizada!');
      onUpdate();
    } catch (error) {
      console.error('Erro ao fazer upload:', error);
      toast.error('Erro ao fazer upload da imagem');
    } finally {
      setUploadingImage(false);
      setImageToCrop(null);
    }
  };

  const handleRemoveImage = async () => {
    if (!receita) return;
    
    try {
      setUploadingImage(true);
      
      // Atualizar receita no banco para remover imagem_url
      const { error: updateError } = await supabase
        .from('receitas')
        .update({ imagem_url: null })
        .eq('id', receita.id);
      
      if (updateError) throw updateError;
      
      // Deletar arquivo do storage
      if (receita.imagem_url) {
        const fileName = receita.imagem_url.split('/').pop();
        if (fileName) {
          await supabase.storage
            .from('receitas-images')
            .remove([`${receita.user_id}/${fileName}`]);
        }
      }
      
      // Limpar preview local
      setImagePreview(null);
      
      toast.success('Imagem removida!');
      onUpdate();
    } catch (error) {
      console.error('Erro ao remover imagem:', error);
      toast.error('Erro ao remover imagem');
    } finally {
      setUploadingImage(false);
    }
  };

  return (
    <div className="space-y-6">

      {/* SEÇÃO 1: Nome da Receita (largura total) - PRIMEIRO */}
      <Card className="glass-card overflow-hidden">
        <div className="h-1 bg-gradient-to-r from-[#7328b1] to-[#af1188]" />
        <CardContent className="p-6">
      <div className="space-y-2">
        <Label htmlFor="nome">Nome da Receita *</Label>
        <Input
          id="nome"
          value={formData.nome || ''}
          onChange={(e) => onFormChange('nome', e.target.value)}
          placeholder="Nome da receita"
          required
          autoFocus
        />
      </div>
        </CardContent>
      </Card>

      {/* SEÇÃO 2: Imagem + Conservação lado a lado */}
      <Card className="glass-card overflow-hidden">
        <div className="h-1 bg-gradient-to-r from-[#0483e4] to-[#2c4dc7]" />
        <CardContent className="p-3 md:p-6">
      <div className="recipe-general-grid grid grid-cols-1 gap-4 md:gap-6">

        {/* Upload de Imagem */}
        <div className="flex w-full max-w-[280px] flex-col gap-2">
          <Label>Imagem da Receita</Label>
          <div className="relative aspect-square bg-muted rounded-lg overflow-hidden border-2 border-dashed border-muted-foreground/25 hover:border-muted-foreground/50 transition-colors">
            {imagePreview || receita?.imagem_url ? (
              <>
                <img 
                  src={imagePreview || receita?.imagem_url} 
                  alt="Imagem da receita"
                  className="w-full h-full object-cover"
                />
                <div className="absolute bottom-2 right-2 flex gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => document.getElementById('image-upload')?.click()}
                    disabled={uploadingImage}
                  >
                    <Camera className="h-4 w-4 mr-2" />
                    Alterar
                  </Button>
                  <Button
                    variant="destructive"
                    size="sm"
                    onClick={handleRemoveImage}
                    disabled={uploadingImage}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </>
            ) : (
              <label 
                htmlFor="image-upload"
                className="flex flex-col items-center justify-center h-full cursor-pointer p-4 text-center"
              >
                <Camera className="h-12 w-12 mb-2 text-muted-foreground" />
                <span className="text-sm font-medium">Clique para adicionar</span>
                <span className="text-xs text-muted-foreground mt-1">
                  A imagem será redimensionada automaticamente
                </span>
              </label>
            )}
            
            <input
              id="image-upload"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleFileSelect(file);
              }}
              disabled={uploadingImage}
            />
            
            {uploadingImage && (
              <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
                <Loader2 className="h-8 w-8 animate-spin text-white" />
              </div>
            )}
          </div>
          <div className="mt-auto space-y-2 pt-3">
            <Label htmlFor="codigo-pdv">Código PDV</Label>
            <Input
              id="codigo-pdv"
              type="text"
              value={formData.codigo_pdv || ''}
              onChange={(event) => onFormChange('codigo_pdv', event.target.value)}
              maxLength={64}
              autoComplete="off"
              spellCheck={false}
            />
          </div>
        </div>

        {/* Conservação */}
        <div className="flex min-w-0 flex-col gap-2">
          <Label>Conservação</Label>
          <div className="recipe-preservation-panel flex flex-1 flex-col justify-between gap-4 border rounded-lg p-3 md:p-4">
            {/* Congelado */}
            <div className="recipe-preservation-grid grid grid-cols-2 gap-2 md:gap-4 items-end">
              <Label className="text-sm font-medium pb-0 md:pb-2 recipe-preservation-wide col-span-2">Congelado</Label>
              <div className="space-y-1.5">
                <Label htmlFor="temp_congelado" className="text-xs text-muted-foreground">Temp. °C</Label>
                <TemperatureInput
                  id="temp_congelado"
                  value={formData.conservacao?.congelado?.temperatura || 0}
                  onChange={(value) => onFormChange('conservacao', {
                    ...formData.conservacao,
                    congelado: { ...formData.conservacao?.congelado, temperatura: value }
                  })}
                  placeholder=""
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="tempo_congelado" className="text-xs text-muted-foreground">Tempo</Label>
                <NumericInputPtBr
                  id="tempo_congelado"
                  tipo="quantidade_un"
                  value={formData.conservacao?.congelado?.tempo || 0}
                  onChange={(value) => onFormChange('conservacao', {
                    ...formData.conservacao,
                    congelado: { ...formData.conservacao?.congelado, tempo: value }
                  })}
                  placeholder=""
                />
              </div>
              <div className="recipe-preservation-wide col-span-2">
                <Select
                  value={formData.conservacao?.congelado?.unidade || 'dias'}
                  onValueChange={(value) => onFormChange('conservacao', {
                    ...formData.conservacao,
                    congelado: { ...formData.conservacao?.congelado, unidade: value }
                  })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="horas">horas</SelectItem>
                    <SelectItem value="dias">dias</SelectItem>
                    <SelectItem value="meses">meses</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Refrigerado */}
            <div className="recipe-preservation-grid grid grid-cols-2 gap-2 md:gap-4 items-end border-t md:border-t-0 pt-4 md:pt-0">
              <Label className="text-sm font-medium pb-0 md:pb-2 recipe-preservation-wide col-span-2">Refrigerado</Label>
              <div className="space-y-1.5">
                <Label htmlFor="temp_refrigerado" className="text-xs text-muted-foreground">Temp. °C</Label>
                <TemperatureInput
                  id="temp_refrigerado"
                  value={formData.conservacao?.refrigerado?.temperatura || 0}
                  onChange={(value) => onFormChange('conservacao', {
                    ...formData.conservacao,
                    refrigerado: { ...formData.conservacao?.refrigerado, temperatura: value }
                  })}
                  placeholder=""
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="tempo_refrigerado" className="text-xs text-muted-foreground">Tempo</Label>
                <NumericInputPtBr
                  id="tempo_refrigerado"
                  tipo="quantidade_un"
                  value={formData.conservacao?.refrigerado?.tempo || 0}
                  onChange={(value) => onFormChange('conservacao', {
                    ...formData.conservacao,
                    refrigerado: { ...formData.conservacao?.refrigerado, tempo: value }
                  })}
                  placeholder=""
                />
              </div>
              <div className="recipe-preservation-wide col-span-2">
                <Select
                  value={formData.conservacao?.refrigerado?.unidade || 'dias'}
                  onValueChange={(value) => onFormChange('conservacao', {
                    ...formData.conservacao,
                    refrigerado: { ...formData.conservacao?.refrigerado, unidade: value }
                  })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="horas">horas</SelectItem>
                    <SelectItem value="dias">dias</SelectItem>
                    <SelectItem value="meses">meses</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Ambiente */}
            <div className="recipe-preservation-grid grid grid-cols-2 gap-2 md:gap-4 items-end border-t md:border-t-0 pt-4 md:pt-0">
              <Label className="text-sm font-medium pb-0 md:pb-2 recipe-preservation-wide col-span-2">Ambiente</Label>
              <div className="space-y-1.5">
                <Label htmlFor="temp_ambiente" className="text-xs text-muted-foreground">Temp. °C</Label>
                <TemperatureInput
                  id="temp_ambiente"
                  value={formData.conservacao?.ambiente?.temperatura || 0}
                  onChange={(value) => onFormChange('conservacao', {
                    ...formData.conservacao,
                    ambiente: { ...formData.conservacao?.ambiente, temperatura: value }
                  })}
                  placeholder=""
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="tempo_ambiente" className="text-xs text-muted-foreground">Tempo</Label>
                <NumericInputPtBr
                  id="tempo_ambiente"
                  tipo="quantidade_un"
                  value={formData.conservacao?.ambiente?.tempo || 0}
                  onChange={(value) => onFormChange('conservacao', {
                    ...formData.conservacao,
                    ambiente: { ...formData.conservacao?.ambiente, tempo: value }
                  })}
                  placeholder=""
                />
              </div>
              <div className="recipe-preservation-wide col-span-2">
                <Select
                  value={formData.conservacao?.ambiente?.unidade || 'horas'}
                  onValueChange={(value) => onFormChange('conservacao', {
                    ...formData.conservacao,
                    ambiente: { ...formData.conservacao?.ambiente, unidade: value }
                  })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="horas">horas</SelectItem>
                    <SelectItem value="dias">dias</SelectItem>
                    <SelectItem value="meses">meses</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

        </div>
      </div>
        </CardContent>
      </Card>

      {/* SEÇÃO 3: Modo de Preparo (largura total) */}
      <Card className="glass-card overflow-hidden">
        <div className="h-1 bg-gradient-to-r from-[#dd0b52] to-[#f96e0c]" />
        <CardContent className="p-6">
      <div className="space-y-2">
        <Label>Passos de Preparo</Label>
        <div className="space-y-3">
          {(() => {
            const passos = tempPassos;
            return passos.length > 0 ? (
              passos.map((passo, index) => (
                <div key={passo.id} className="flex gap-3 items-start border rounded-lg p-4">
                  <div className="flex-shrink-0 w-8 h-8 rounded-full bg-primary text-primary-foreground flex items-center justify-center font-semibold">
                    {index + 1}
                  </div>
                  
                  {mode === 'edit' && editandoPasso === passo.id ? (
                    <div className="flex-1 space-y-2">
                      <Textarea
                        value={textoEdicao}
                        onChange={(e) => setTextoEdicao(e.target.value)}
                        rows={3}
                        autoFocus
                      />
                      <div className="flex gap-2">
                        <Button size="sm" onClick={() => handleEditPasso(passo.id)}>{localizeText("Salvar")}</Button>
                        <Button 
                          size="sm" 
                          variant="ghost" 
                          onClick={() => {
                            setEditandoPasso(null);
                            setTextoEdicao('');
                          }}
                        >
                          Cancelar
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="flex-1">
                        <p className="text-sm whitespace-pre-wrap">{passo.descricao}</p>
                      </div>
                      <div className="flex gap-1">
                        {mode === 'edit' && (
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => {
                              setEditandoPasso(passo.id);
                              setTextoEdicao(passo.descricao);
                            }}
                            title="Editar passo"
                          >
                            <Edit className="h-4 w-4" />
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleRemovePasso(passo.id)}
                          title="Remover passo"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </>
                  )}
                </div>
              ))
            ) : (
              <p className="text-sm text-muted-foreground">Nenhum passo adicionado ainda</p>
            );
          })()}

          <div className="space-y-2">
            <Textarea
              value={novoPasso}
              onChange={(e) => setNovoPasso(e.target.value)}
              placeholder="Descreva o próximo passo..."
              rows={3}
            />
            <Button onClick={handleAddPasso} disabled={!novoPasso.trim()}>
              <Plus className="h-4 w-4 mr-2" />
              Adicionar Passo
            </Button>
          </div>
        </div>
      </div>
        </CardContent>
      </Card>

      {/* SEÇÃO 4: Observações (largura total) */}
      <Card className="glass-card overflow-hidden">
        <div className="h-1 bg-gradient-to-r from-[#16a34a] to-[#15803d]" />
        <CardContent className="p-6">
      <div className="space-y-2">
        <Label htmlFor="observacoes">Observações</Label>
        <Textarea
          id="observacoes"
          value={formData.observacoes || ''}
          onChange={(e) => onFormChange('observacoes', e.target.value)}
          placeholder="Observações gerais sobre a receita..."
          rows={4}
        />
      </div>
        </CardContent>
      </Card>

      {/* Modal de Crop de Imagem */}
      {imageToCrop && (
        <Suspense fallback={<p role="status" className="text-sm text-muted-foreground">Carregando editor de imagem…</p>}>
        <ImageCropperModal
          open={cropperOpen}
          onClose={() => {
            setCropperOpen(false);
            setImageToCrop(null);
          }}
          imageSrc={imageToCrop}
          onCropComplete={handleCropComplete}
        />
        </Suspense>
      )}
    </div>
  );
}
